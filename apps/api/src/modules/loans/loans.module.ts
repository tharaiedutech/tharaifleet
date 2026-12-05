import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { emiAmount, formatVehicleNo, todayIST } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { dateOnly } from '../../common/serialize';
import { buildSchedule, dueDate } from './loan.schedule';
import { parseBody } from '../../common/validation';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

const TERM_FIELDS = ['principal', 'interestPct', 'tenureMonths', 'startDate', 'emiDueDay', 'emiAmount'];

@Injectable()
class LoanHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private prisma: PrismaService,
    private seq: SequenceService,
  ) {}

  onModuleInit() {
    const prisma = this.prisma;

    this.hooks.register('loans', {
      include: { vehicle: { select: { regNo: true, vehicleType: true, seatCapacity: true } } },
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (m.loanFor === 'VEHICLE' && !m.vehicleId) throw new BadRequestException({ message: 'Select the vehicle', errors: { vehicleId: 'Required for a vehicle loan' } });
        if (m.loanFor !== 'VEHICLE') data.vehicleId = null;
        if (m.vehicleId && !m.siteId) {
          const v = await db.vehicle.findFirst({ where: { id: m.vehicleId }, select: { siteId: true } });
          if (v?.siteId) data.siteId = v.siteId;
        }
        const termsChanged = existing && TERM_FIELDS.some((f) => f in data && String(data[f] ?? '') !== String(existing[f] ?? ''));
        if (termsChanged) {
          const paid = await prisma.emiSchedule.count({ where: { loanId: existing.id, status: 'PAID' } });
          if (paid) throw new BadRequestException(`${paid} EMI(s) already paid — loan terms can no longer be changed. Close this loan and add a new one for a restructure.`);
        }
        if (!existing || termsChanged || data.emiAmount === null) {
          if (m.emiAmount === null || m.emiAmount === undefined || data.emiAmount === null) data.emiAmount = emiAmount(n(m.principal), n(m.interestPct), n(m.tenureMonths));
          const start = new Date(m.startDate);
          const offset = start.getUTCDate() >= n(m.emiDueDay) ? 1 : 0;
          data.endDate = dueDate(start, n(m.tenureMonths) - 1 + offset, n(m.emiDueDay));
        }
      },
      async afterSave(_h, row, _x, existing) {
        const regenerate = !existing || TERM_FIELDS.some((f) => String(row[f] ?? '') !== String(existing[f] ?? ''));
        if (!regenerate) return;
        await prisma.emiSchedule.deleteMany({ where: { loanId: row.id } });
        const rows = buildSchedule(n(row.principal), n(row.interestPct), n(row.tenureMonths), n(row.emiAmount), row.startDate, row.emiDueDay);
        await prisma.emiSchedule.createMany({ data: rows.map((r) => ({ ...r, loanId: row.id })) });
      },
      async decorate(rows) {
        const ids = rows.map((r) => r.id);
        const emis = await prisma.emiSchedule.findMany({ where: { loanId: { in: ids } }, orderBy: { installmentNo: 'asc' } });
        const today = todayIST();
        for (const r of rows) {
          const e = emis.filter((x) => x.loanId === r.id);
          const paid = e.filter((x) => x.status === 'PAID');
          const next = e.find((x) => x.status !== 'PAID');
          r.totalEmis = e.length;
          r.paidEmis = paid.length;
          r.pendingEmis = e.length - paid.length;
          r.outstanding = next ? n(next.openingBal) : 0;
          r.nextDue = next?.dueDate ?? null;
          r.overdueEmis = e.filter((x) => x.status !== 'PAID' && iso(x.dueDate) < today).length;
          r.lastEmi = paid.length ? paid[paid.length - 1].paidDate ?? paid[paid.length - 1].dueDate : null;
          r.vehicleType = r.vehicle?.vehicleType ?? null;
          r.seater = r.vehicle?.seatCapacity ?? null;
        }
      },
      async beforeDelete(_h, l) {
        const paid = await prisma.emiSchedule.count({ where: { loanId: l.id, status: 'PAID' } });
        if (paid) throw new BadRequestException(`Loan has ${paid} paid EMI(s); close it instead of deleting`);
      },
    });

    this.hooks.register('advances', {
      include: { deductions: { orderBy: { deductDate: 'asc' } } },
      async beforeSave(_h, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (m.personCategory === 'DRIVER' && !m.driverId) throw new BadRequestException({ message: 'Select the driver', errors: { driverId: 'Required' } });
        if (m.personCategory === 'EMPLOYEE' && !m.employeeId) throw new BadRequestException({ message: 'Select the employee', errors: { employeeId: 'Required' } });
        if (m.personCategory === 'DRIVER') data.employeeId = null;
        else data.driverId = null;
        if (n(m.monthlyDeduction) > n(m.amount)) throw new BadRequestException({ message: 'Monthly deduction is more than the advance', errors: { monthlyDeduction: 'Cannot exceed amount' } });
        data.installments = Math.ceil(n(m.amount) / Math.max(n(m.monthlyDeduction), 1));
      },
      decorate(rows) {
        for (const r of rows) {
          const d = r.deductions ?? [];
          const recovered = d.reduce((s: number, x: any) => s + n(x.amount), 0);
          const out = Math.max(n(r.amount) - recovered, 0);
          r.completed = d.length;
          r.recovered = r2(recovered);
          r.outstanding = r2(out);
          r.lastDeduction = d.length ? d[d.length - 1].deductDate : null;
          const monthsLeft = Math.ceil(out / Math.max(n(r.monthlyDeduction), 1));
          const startAt = d.length ? new Date(d[d.length - 1].deductDate) : new Date(r.recoveryStart);
          r.expectedClosure = out <= 0 ? r.lastDeduction : iso(new Date(Date.UTC(startAt.getUTCFullYear(), startAt.getUTCMonth() + (d.length ? monthsLeft : monthsLeft - 1), 28)));
          delete r.deductions;
        }
      },
      async beforeDelete(_h, a) {
        if (await prisma.advanceDeduction.count({ where: { advanceId: a.id } })) throw new BadRequestException('Advance has recoveries recorded; it cannot be deleted');
      },
    });

    const seq = this.seq;
    this.hooks.register('employees', {
      async beforeSave({ ctx }, data, _x, existing) {
        if (!existing) data.uniqueId = await seq.code(ctx.companyId, 'TF-EMP', 5);
        if (typeof data.aadhaarNo === 'string' && data.aadhaarNo.includes('X')) delete data.aadhaarNo;
      },
      decorate(rows) {
        for (const r of rows) {
          r.experience = r.dateOfJoining ? Math.round(((Date.now() - Date.parse(r.dateOfJoining)) / (365.25 * 86400000)) * 10) / 10 : null;
          if (r.aadhaarNo) r.aadhaarNo = r.aadhaarNo.replace(/\d(?=\d{4})/g, 'X');
        }
      },
      async onActiveChange({ db }, e, active) {
        await db.employee.update({ where: { id: e.id }, data: { relievedDate: active ? null : dateOnly(todayIST()) } });
      },
    });
  }
}

@Controller()
class LoansController {
  constructor(private prisma: PrismaService) {}

  private async loan(ctx: RequestCtx, id: string) {
    const l = await this.prisma.forTenant(ctx).loan.findFirst({ where: { id }, include: { vehicle: { select: { regNo: true } } } });
    if (!l) throw new NotFoundException('Loan not found');
    return l;
  }

  @Get('loans/:id/schedule')
  @Can('loans', 'view')
  async schedule(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const l = await this.loan(ctx, id);
    const today = todayIST();
    const rows = await this.prisma.emiSchedule.findMany({ where: { loanId: l.id }, orderBy: { installmentNo: 'asc' } });
    return rows.map((r) => ({ ...r, status: r.status !== 'PAID' && iso(r.dueDate) < today ? 'OVERDUE' : r.status }));
  }

  /** Mark an EMI paid (optionally posting a Day Book debit) */
  @Post('loans/emi/:emiId/pay')
  @Can('loans', 'edit')
  async pay(@Ctx() ctx: RequestCtx, @Param('emiId') emiId: string, @Body() body: unknown) {
    const p = parseBody(z.object({ paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amount: z.number().positive().optional(), paymentRef: z.string().optional(), bankAccountId: z.string().optional() }), body);
    const emi = await this.prisma.emiSchedule.findUnique({ where: { id: emiId }, include: { loan: true } });
    if (!emi || emi.loan.companyId !== ctx.companyId || emi.loan.deletedAt) throw new NotFoundException('EMI not found');
    if (emi.status === 'PAID') throw new BadRequestException('EMI already paid');
    const earlier = await this.prisma.emiSchedule.count({ where: { loanId: emi.loanId, installmentNo: { lt: emi.installmentNo }, status: { not: 'PAID' } } });
    if (earlier) throw new BadRequestException(`Pay the ${earlier} earlier EMI(s) first`);
    const amount = p.amount ?? n(emi.emiAmount);
    await this.prisma.emiSchedule.update({ where: { id: emiId }, data: { status: 'PAID', paidDate: dateOnly(p.paidDate), paidAmount: amount, paymentRef: p.paymentRef } });
    if (p.bankAccountId) {
      await this.prisma.forTenant(ctx).dayBookEntry.create({
        data: {
          companyId: ctx.companyId, entryDate: dateOnly(p.paidDate)!, type: 'DEBIT', category: 'Loan EMI', amount,
          description: `EMI ${emi.installmentNo} – ${emi.loan.loanUid} (${emi.loan.banker})`, paymentMode: 'NEFT', reference: p.paymentRef, bankAccountId: p.bankAccountId,
          sourceType: 'EmiSchedule', sourceId: emi.id,
        },
      });
    }
    const left = await this.prisma.emiSchedule.count({ where: { loanId: emi.loanId, status: { not: 'PAID' } } });
    if (!left) await this.prisma.loan.update({ where: { id: emi.loanId }, data: { status: 'CLOSED' } });
    return { ok: true, closed: !left };
  }

  @Post('loans/emi/:emiId/unpay')
  @Can('loans', 'edit')
  async unpay(@Ctx() ctx: RequestCtx, @Param('emiId') emiId: string) {
    const emi = await this.prisma.emiSchedule.findUnique({ where: { id: emiId }, include: { loan: true } });
    if (!emi || emi.loan.companyId !== ctx.companyId) throw new NotFoundException('EMI not found');
    const later = await this.prisma.emiSchedule.count({ where: { loanId: emi.loanId, installmentNo: { gt: emi.installmentNo }, status: 'PAID' } });
    if (later) throw new BadRequestException('Undo the later paid EMIs first');
    await this.prisma.emiSchedule.update({ where: { id: emiId }, data: { status: 'DUE', paidDate: null, paidAmount: null, paymentRef: null } });
    await this.prisma.dayBookEntry.updateMany({ where: { companyId: ctx.companyId, sourceType: 'EmiSchedule', sourceId: emiId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (emi.loan.status === 'CLOSED') await this.prisma.loan.update({ where: { id: emi.loanId }, data: { status: 'ACTIVE' } });
    return { ok: true };
  }

  /** EMI analytics: due this period, paid, overdue, outstanding + 12-month chart */
  @Get('loans/dashboard')
  @Can('loans.dashboard', 'view')
  async dashboard(@Ctx() ctx: RequestCtx, @Query('from') from: string, @Query('to') to: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '')) throw new BadRequestException('from/to required');
    const today = todayIST();
    const loanWhere = { loan: { companyId: ctx.companyId, deletedAt: null, ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) } };
    const range = { gte: dateOnly(from)!, lte: dateOnly(to)! };
    const [dueAgg, paidAgg, overdue, loans] = await Promise.all([
      this.prisma.emiSchedule.aggregate({ where: { ...loanWhere, dueDate: range }, _sum: { emiAmount: true }, _count: { _all: true } }),
      this.prisma.emiSchedule.aggregate({ where: { ...loanWhere, dueDate: range, status: 'PAID' }, _sum: { emiAmount: true }, _count: { _all: true } }),
      this.prisma.emiSchedule.findMany({ where: { ...loanWhere, status: { not: 'PAID' }, dueDate: { lt: dateOnly(today)! } }, include: { loan: { include: { vehicle: { select: { regNo: true } } } } }, orderBy: { dueDate: 'asc' } }),
      this.prisma.forTenant(ctx).loan.findMany({ where: { status: 'ACTIVE', ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) }, include: { emis: true, vehicle: { select: { regNo: true } } } }),
    ]);
    const outstanding = loans.reduce((s, l) => s + n(l.emis.find((e) => e.status !== 'PAID')?.openingBal), 0);
    // next 12 months schedule: principal vs interest
    const months: Record<string, { month: string; principal: number; interest: number; paid: number }> = {};
    const start = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, 1));
    for (let i = -5; i <= 6; i++) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      months[iso(d).slice(0, 7)] = { month: iso(d).slice(0, 7), principal: 0, interest: 0, paid: 0 };
    }
    for (const l of loans)
      for (const e of l.emis) {
        const k = iso(e.dueDate).slice(0, 7);
        if (!months[k]) continue;
        months[k].principal += n(e.principal);
        months[k].interest += n(e.interest);
        if (e.status === 'PAID') months[k].paid += n(e.emiAmount);
      }
    const byBanker: Record<string, number> = {};
    loans.forEach((l) => (byBanker[l.banker] = (byBanker[l.banker] ?? 0) + n(l.emis.find((e) => e.status !== 'PAID')?.openingBal)));
    return {
      dueThisPeriod: { amount: r2(n(dueAgg._sum.emiAmount)), count: dueAgg._count._all },
      paid: { amount: r2(n(paidAgg._sum.emiAmount)), count: paidAgg._count._all },
      overdue: { amount: r2(overdue.reduce((s, e) => s + n(e.emiAmount), 0)), count: overdue.length },
      outstanding: r2(outstanding),
      activeLoans: loans.length,
      monthlyEmi: r2(loans.reduce((s, l) => s + n(l.emiAmount), 0)),
      chart: Object.values(months).map((m) => ({ ...m, principal: Math.round(m.principal), interest: Math.round(m.interest), paid: Math.round(m.paid) })),
      byBanker: Object.entries(byBanker).map(([banker, amount]) => ({ banker, amount: Math.round(amount) })),
      overdueList: overdue.map((e) => ({ id: e.id, loanId: e.loanId, loanUid: e.loan.loanUid, banker: e.loan.banker, vehicle: e.loan.vehicle ? formatVehicleNo(e.loan.vehicle.regNo) : null, installmentNo: e.installmentNo, dueDate: e.dueDate, amount: n(e.emiAmount), daysLate: Math.round((Date.parse(today) - e.dueDate.getTime()) / 86400000) })),
    };
  }

  /** Compare Loans: side-by-side terms and totals */
  @Get('loans/compare')
  @Can('loans', 'view')
  async compare(@Ctx() ctx: RequestCtx, @Query('ids') ids: string) {
    const list = (ids ?? '').split(',').filter(Boolean).slice(0, 4);
    if (list.length < 2) throw new BadRequestException('Select 2 to 4 loans to compare');
    const loans = await this.prisma.forTenant(ctx).loan.findMany({ where: { id: { in: list } }, include: { emis: true, vehicle: { select: { regNo: true } } } });
    return loans.map((l) => {
      const totalInterest = l.emis.reduce((s, e) => s + n(e.interest), 0);
      const paid = l.emis.filter((e) => e.status === 'PAID');
      return {
        id: l.id, loanUid: l.loanUid, banker: l.banker, vehicle: l.vehicle ? formatVehicleNo(l.vehicle.regNo) : null, principal: n(l.principal), interestPct: n(l.interestPct),
        tenureMonths: l.tenureMonths, emiAmount: n(l.emiAmount), totalInterest: Math.round(totalInterest), totalPayable: Math.round(n(l.principal) + totalInterest),
        paidEmis: paid.length, paidAmount: Math.round(paid.reduce((s, e) => s + n(e.emiAmount), 0)), outstanding: Math.round(n(l.emis.find((e) => e.status !== 'PAID')?.openingBal)),
        startDate: l.startDate, endDate: l.endDate, effectiveCostPct: n(l.principal) ? Math.round((totalInterest / n(l.principal)) * 1000) / 10 : 0,
      };
    });
  }

  /** Vehicle Loan Mapping: which vehicles have active loans */
  @Get('loans/vehicle-mapping')
  @Can('loans', 'view')
  async mapping(@Ctx() ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const vehicles = await db.vehicle.findMany({
      where: { isActive: true, ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) },
      select: { id: true, regNo: true, vehicleType: true, isFinanced: true, financierName: true, site: { select: { name: true } }, loans: { where: { deletedAt: null, status: 'ACTIVE' }, select: { id: true, loanUid: true, banker: true, emiAmount: true } } },
      orderBy: { regNo: 'asc' },
    });
    return vehicles.map((v) => ({
      id: v.id, vehicle: formatVehicleNo(v.regNo), type: v.vehicleType, site: v.site?.name, isFinanced: v.isFinanced, financier: v.financierName,
      mapped: v.loans.length > 0, loans: v.loans.map((l) => ({ ...l, emiAmount: n(l.emiAmount) })),
      warning: v.isFinanced && !v.loans.length ? 'Marked financed but no loan recorded' : null,
    }));
  }

  /** Cash repayment of an advance outside payroll */
  @Post('advances/:id/recover')
  @Can('advances', 'edit')
  async recover(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ amount: z.number().positive(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), body);
    const a = await this.prisma.forTenant(ctx).employeeAdvance.findFirst({ where: { id }, include: { deductions: true } });
    if (!a) throw new NotFoundException('Advance not found');
    const out = n(a.amount) - a.deductions.reduce((s, d) => s + n(d.amount), 0);
    if (p.amount > out + 0.005) throw new BadRequestException(`Only ${out} is outstanding`);
    await this.prisma.advanceDeduction.create({ data: { advanceId: a.id, deductDate: dateOnly(p.date)!, amount: p.amount } });
    if (p.amount >= out - 0.005) await this.prisma.employeeAdvance.update({ where: { id: a.id }, data: { status: 'CLOSED' } });
    return { ok: true, outstanding: r2(out - p.amount) };
  }
}

@Module({ controllers: [LoansController], providers: [LoanHooks] })
export class LoansModule {}

