import { BadRequestException, Body, Controller, Get, Injectable, Module, OnModuleInit, Post, Put, Query, Res } from '@nestjs/common';
import { formatDate, formatINR, formatIndianNumber, todayIST } from '@tharai/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PdfService } from '../../common/pdf/pdf.service';
import { PrismaService, type TenantClient } from '../../common/prisma/prisma.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { paymentStatus } from '../fuel/fuel.module';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Balance of one book (or all books) at the START of a date */
async function openingAt(db: TenantClient, date: string, bankAccountId?: string) {
  const accounts = await db.bankAccount.findMany({ where: { isActive: true, ...(bankAccountId ? { id: bankAccountId } : {}) } });
  let opening = 0;
  for (const a of accounts) {
    const since = a.openingDate ? iso(a.openingDate) : '1900-01-01';
    if (since > date) continue; // account opened after this date
    opening += n(a.openingBalance);
    const g = await db.dayBookEntry.groupBy({ by: ['type'], where: { bankAccountId: a.id, entryDate: { gte: dateOnly(since)!, lt: dateOnly(date)! } }, _sum: { amount: true } });
    for (const x of g) opening += x.type === 'CREDIT' ? n(x._sum.amount) : -n(x._sum.amount);
  }
  if (!bankAccountId) {
    // entries not tied to any book count in the combined view
    const g = await db.dayBookEntry.groupBy({ by: ['type'], where: { bankAccountId: null, entryDate: { lt: dateOnly(date)! } }, _sum: { amount: true } });
    for (const x of g) opening += x.type === 'CREDIT' ? n(x._sum.amount) : -n(x._sum.amount);
  }
  return r2(opening);
}

@Injectable()
class FinanceHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}

  onModuleInit() {
    this.hooks.register('bank-accounts', {
      async decorate(rows, { db }) {
        const tomorrow = new Date(Date.parse(todayIST()) + 86400000).toISOString().slice(0, 10);
        for (const r of rows) r.currentBalance = await openingAt(db, tomorrow, r.id);
      },
      async beforeDelete({ db }, a) {
        if (await db.dayBookEntry.count({ where: { bankAccountId: a.id } })) throw new BadRequestException('Account has day book entries — deactivate it instead');
      },
    });

    this.hooks.register('expense-categories', {
      async beforeDelete({ db }, c) {
        if (await db.expense.count({ where: { categoryId: c.id } })) throw new BadRequestException('Category has expenses — deactivate it instead');
      },
    });

    this.hooks.register('expenses', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const amount = n(m.amount);
        const paid = n(m.paidAmount);
        if (paid > amount + 0.005) throw new BadRequestException({ message: 'Paid amount is more than the expense', errors: { paidAmount: 'Cannot exceed amount' } });
        data.paymentStatus = paymentStatus(amount, paid);
        if (!m.siteId && m.vehicleId) {
          const v = await db.vehicle.findFirst({ where: { id: m.vehicleId }, select: { siteId: true } });
          if (v?.siteId) data.siteId = v.siteId;
        }
      },
      async decorate(rows, { db }) {
        const withBill = new Set(
          (await db.attachment.findMany({ where: { entityType: 'Expense', entityId: { in: rows.map((r) => r.id) } }, select: { entityId: true } })).map((a) => a.entityId),
        );
        for (const r of rows) {
          r.remainingAmount = r2(Math.max(n(r.amount) - n(r.paidAmount), 0));
          r.billStatus = withBill.has(r.id) ? 'Uploaded' : 'Pending';
        }
      },
    });
  }
}

@Controller()
class FinanceController {
  constructor(
    private prisma: PrismaService,
    private pdf: PdfService,
  ) {}

  /** Day-wise statement + detailed ledger with running balance */
  @Get('daybook/statement')
  @Can('daybook', 'view')
  async statement(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(
      z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), bankAccountId: z.string().optional(), type: z.enum(['CREDIT', 'DEBIT']).optional(), category: z.string().optional() }),
      q,
    );
    return this.buildStatement(ctx, p);
  }

  private async buildStatement(ctx: RequestCtx, p: { from: string; to: string; bankAccountId?: string; type?: 'CREDIT' | 'DEBIT'; category?: string }) {
    const db = this.prisma.forTenant(ctx);
    const opening = await openingAt(db, p.from, p.bankAccountId);
    const entries = await db.dayBookEntry.findMany({
      where: {
        entryDate: { gte: dateOnly(p.from)!, lte: dateOnly(p.to)! },
        ...(p.bankAccountId ? { bankAccountId: p.bankAccountId } : {}),
        ...(p.type ? { type: p.type } : {}),
        ...(p.category ? { category: p.category } : {}),
      },
      include: { bankAccount: { select: { bankName: true } } },
      orderBy: [{ entryDate: 'asc' }, { createdAt: 'asc' }],
    });
    // filters by type/category show a partial ledger; balance still runs from the true opening
    let bal = opening;
    let credits = 0;
    let debits = 0;
    const days = new Map<string, { date: string; opening: number; credit: number; debit: number; closing: number; count: number }>();
    const ledger = entries.map((e) => {
      const amt = n(e.amount);
      const d = iso(e.entryDate);
      const day = days.get(d) ?? { date: d, opening: bal, credit: 0, debit: 0, closing: bal, count: 0 };
      if (e.type === 'CREDIT') {
        bal += amt;
        credits += amt;
        day.credit += amt;
      } else {
        bal -= amt;
        debits += amt;
        day.debit += amt;
      }
      day.closing = r2(bal);
      day.count++;
      days.set(d, day);
      return {
        id: e.id, entryDate: e.entryDate, type: e.type, category: e.category, description: e.description, paymentMode: e.paymentMode, reference: e.reference,
        account: e.bankAccount?.bankName ?? '—', credit: e.type === 'CREDIT' ? amt : 0, debit: e.type === 'DEBIT' ? amt : 0, balance: r2(bal),
      };
    });
    return {
      opening,
      credits: r2(credits),
      debits: r2(debits),
      closing: r2(opening + credits - debits),
      days: [...days.values()].map((d) => ({ ...d, opening: r2(d.opening), credit: r2(d.credit), debit: r2(d.debit) })),
      ledger,
    };
  }

  @Get('daybook/statement/pdf')
  @Can('daybook', 'export')
  async statementPdf(@Ctx() ctx: RequestCtx, @Query() q: any, @Res() res: Response) {
    const p = parseBody(z.object({ from: z.string(), to: z.string(), bankAccountId: z.string().optional(), type: z.enum(['CREDIT', 'DEBIT']).optional(), category: z.string().optional(), view: z.enum(['days', 'ledger']).default('ledger') }), q);
    const s = await this.buildStatement(ctx, p);
    const company = await this.prisma.company.findUnique({ where: { id: ctx.companyId } });
    const sub = `${formatDate(p.from)} to ${formatDate(p.to)} · Opening Rs. ${formatIndianNumber(s.opening, 2)} · Credits Rs. ${formatIndianNumber(s.credits, 2)} · Debits Rs. ${formatIndianNumber(s.debits, 2)} · Closing Rs. ${formatIndianNumber(s.closing, 2)}`;
    const buf =
      p.view === 'days'
        ? await this.pdf.table('Day Book – Day-wise Statement', company?.name ?? '', [
            { key: 'date', label: 'Date', type: 'date' }, { key: 'opening', label: 'Opening', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' },
            { key: 'debit', label: 'Debit', type: 'money' }, { key: 'closing', label: 'Closing', type: 'money' }, { key: 'count', label: 'Entries', type: 'number' },
          ], s.days, sub)
        : await this.pdf.table('Day Book – Detailed Ledger', company?.name ?? '', [
            { key: 'entryDate', label: 'Date', type: 'date' }, { key: 'category', label: 'Category' }, { key: 'description', label: 'Description' }, { key: 'account', label: 'Account' },
            { key: 'reference', label: 'Ref' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'debit', label: 'Debit', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' },
          ], s.ledger, sub);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="daybook-${p.from}-${p.to}.pdf"`);
    res.send(buf);
  }

  /** "Add / Set Opening balance" for a book */
  @Put('daybook/opening')
  @Can('daybook', 'edit')
  async setOpening(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(z.object({ bankAccountId: z.string(), amount: z.number(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), body);
    const db = this.prisma.forTenant(ctx);
    const a = await db.bankAccount.findFirst({ where: { id: p.bankAccountId } });
    if (!a) throw new BadRequestException('Account not found');
    return db.bankAccount.update({ where: { id: a.id }, data: { openingBalance: p.amount, openingDate: dateOnly(p.date) } });
  }

  /** "Sort Categories" — persist tab order */
  @Put('expenses/categories/order')
  @Can('expenses', 'edit')
  async order(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const { ids } = parseBody(z.object({ ids: z.array(z.string()).min(1) }), body);
    const db = this.prisma.forTenant(ctx);
    for (const [i, id] of ids.entries()) await db.expenseCategory.updateMany({ where: { id }, data: { sortOrder: (i + 1) * 10 } });
    return { ok: true };
  }

  /** Expense category tabs with counts / totals */
  @Get('expenses/categories/summary')
  @Can('expenses', 'view')
  async categorySummary(@Ctx() ctx: RequestCtx, @Query('from') from?: string, @Query('to') to?: string) {
    const db = this.prisma.forTenant(ctx);
    const cats = await db.expenseCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    const g = await db.expense.groupBy({
      by: ['categoryId'],
      where: { ...(from && to ? { expenseDate: { gte: dateOnly(from)!, lte: dateOnly(to)! } } : {}), ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) },
      _sum: { amount: true },
      _count: { _all: true },
    });
    return cats.map((c) => {
      const x = g.find((y) => y.categoryId === c.id);
      return { id: c.id, name: c.name, reportGroup: c.reportGroup, count: x?._count._all ?? 0, total: n(x?._sum.amount) };
    });
  }

  /** Bulk "Change Payment Status" */
  @Post('expenses/payment-status')
  @Can('expenses', 'edit')
  async bulkPayment(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const { ids, status } = parseBody(z.object({ ids: z.array(z.string()).min(1).max(1000), status: z.enum(['PAID', 'UNPAID']) }), body);
    const db = this.prisma.forTenant(ctx);
    const rows = await db.expense.findMany({ where: { id: { in: ids }, ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) } });
    for (const r of rows) await db.expense.update({ where: { id: r.id }, data: { paidAmount: status === 'PAID' ? r.amount : 0, paymentStatus: status } });
    return { updated: rows.length, label: status === 'PAID' ? 'Paid' : 'Not Paid', total: formatINR(rows.reduce((s, r) => s + n(r.amount), 0)) };
  }
}

@Module({ controllers: [FinanceController], providers: [FinanceHooks] })
export class FinanceModule {}
