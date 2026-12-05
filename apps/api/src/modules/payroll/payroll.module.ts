import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post, Query, Res } from '@nestjs/common';
import { APP_NAME, evalFormula, formatDate, formatIndianNumber, PAYROLL_VARIABLES } from '@tharai/shared';
import type { Response } from 'express';
import type { Content } from 'pdfmake/interfaces';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PdfService } from '../../common/pdf/pdf.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseBody } from '../../common/validation';
import { calculate, generate, loadPerson, PayrollError, periodFor, rupeesInWords, seedPayrollDefaults, type Category, type CalcInput } from './payroll.engine';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const CATEGORY = z.enum(['DRIVER', 'EMPLOYEE', 'SUPERVISOR']);
const RunInput = z.object({
  category: CATEGORY,
  mode: z.enum(['MONTH', 'RANGE']).default('MONTH'),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2020).max(2100),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  templateId: z.string().optional(),
  workingDays: z.number().min(1).max(31).optional(),
  holidayPaid: z.boolean().optional(),
  overwrite: z.boolean().default(false),
});
type RunInputT = z.infer<typeof RunInput>;

@Injectable()
class PayrollHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private prisma: PrismaService,
  ) {}

  onModuleInit() {
    const prisma = this.prisma;

    this.hooks.register('payroll-components', {
      async beforeSave({ db }, data, _x, existing) {
        if (data.code) data.code = String(data.code).toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        const m = { ...(existing ?? {}), ...data };
        if (m.method === 'FORMULA' && !m.formula) throw new BadRequestException({ message: 'Enter the formula', errors: { formula: 'Required for Formula method' } });
        if (m.method === 'TRIP_KM_BASED' && !['TRIPS', 'KM'].includes(String(m.formula ?? 'TRIPS').toUpperCase())) throw new BadRequestException({ message: 'Basis must be TRIPS or KM', errors: { formula: 'TRIPS or KM' } });
        if (m.method === 'SLAB' && !(m.slabs ?? []).length) throw new BadRequestException({ message: 'Add at least one slab', errors: { slabs: 'Required' } });
        if ((m.method === 'FORMULA' || m.method === 'SLAB') && m.formula) {
          // dry-run with every known variable + all component codes = 1000
          const codes = await db.payrollComponent.findMany({ select: { code: true } });
          const vars: Record<string, number> = Object.fromEntries([...PAYROLL_VARIABLES.map((v) => v.name), ...codes.map((c) => c.code), m.code].map((k) => [String(k).toUpperCase(), 1000]));
          try {
            evalFormula(m.formula, vars);
          } catch (e: any) {
            throw new BadRequestException({ message: `Formula error: ${e.message}`, errors: { formula: e.message } });
          }
        }
      },
      async beforeDelete({ db }, c) {
        if (await prisma.payrollTemplateComponent.count({ where: { componentId: c.id, template: { deletedAt: null } } })) throw new BadRequestException('Component is used in a template — remove it there or deactivate it');
        void db;
      },
    });

    this.hooks.register('payroll-templates', {
      include: { components: { include: { component: { select: { id: true, code: true, sortOrder: true } } } } },
      decorate(rows) {
        for (const r of rows) {
          const cs = (r.components ?? []).map((x: any) => x.component).sort((a: any, b: any) => a.sortOrder - b.sortOrder);
          r.componentIds = cs.map((c: any) => c.id);
          r.componentNames = cs.map((c: any) => c.code).join(', ');
          delete r.components;
        }
      },
      beforeSave(_h, data, _x, existing) {
        if (!existing) data.cycleStartDay ??= 1;
      },
      async afterSave(_h, row, extras) {
        if (!extras.componentIds) return;
        await prisma.payrollTemplateComponent.deleteMany({ where: { templateId: row.id } });
        await prisma.payrollTemplateComponent.createMany({ data: (extras.componentIds as string[]).map((componentId) => ({ templateId: row.id, componentId })) });
      },
    });

    this.hooks.register('salary-assignments', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const field = m.category === 'DRIVER' ? 'driverId' : m.category === 'EMPLOYEE' ? 'employeeId' : 'supervisorId';
        if (!m[field]) throw new BadRequestException({ message: `Select the ${m.category.toLowerCase()}`, errors: { [field]: 'Required' } });
        for (const f of ['driverId', 'employeeId', 'supervisorId']) if (f !== field) data[f] = null;
        const t = await db.payrollTemplate.findFirst({ where: { id: m.templateId } });
        if (!t) throw new BadRequestException('Template not found');
        if (t.forCategory !== m.category) throw new BadRequestException({ message: `"${t.name}" is a ${t.forCategory.toLowerCase()} template`, errors: { templateId: 'Wrong category' } });
      },
    });

    this.hooks.register('payslips', {
      include: { driver: { select: { fullName: true } }, employee: { select: { name: true } }, supervisor: { select: { name: true } } },
      decorate(rows) {
        for (const r of rows) {
          r.personName = r.driver?.fullName ?? r.employee?.name ?? r.supervisor?.name ?? '';
          delete r.driver;
          delete r.employee;
          delete r.supervisor;
        }
      },
      async beforeDelete(_h, p) {
        if (p.status === 'PAID') throw new BadRequestException('Paid payslips cannot be deleted');
        const deds = await prisma.advanceDeduction.findMany({ where: { payslipId: p.id } });
        await prisma.advanceDeduction.deleteMany({ where: { payslipId: p.id } });
        if (deds.length) await prisma.employeeAdvance.updateMany({ where: { id: { in: deds.map((d) => d.advanceId) } }, data: { status: 'ACTIVE' } });
      },
    });
  }
}

@Controller('payroll')
class PayrollController {
  constructor(
    private prisma: PrismaService,
    private pdf: PdfService,
  ) {}

  private wrap<T>(p: Promise<T>): Promise<T> {
    return p.catch((e) => {
      if (e instanceof PayrollError) throw new BadRequestException(e.message);
      throw e;
    });
  }

  private async toInput(ctx: RequestCtx, b: RunInputT, personId: string): Promise<CalcInput> {
    let start: string, end: string;
    if (b.mode === 'RANGE') {
      if (!b.from || !b.to || b.from > b.to) throw new BadRequestException('Choose a valid custom date range');
      start = b.from;
      end = b.to;
    } else {
      let cycle = 1;
      const tId = b.templateId ?? (await this.currentAssignment(ctx, b.category, personId))?.templateId;
      if (tId) cycle = (await this.prisma.payrollTemplate.findFirst({ where: { id: tId, companyId: ctx.companyId } }))?.cycleStartDay ?? 1;
      ({ start, end } = periodFor(b.month, b.year, cycle));
    }
    return { companyId: ctx.companyId, category: b.category, personId, periodStart: start, periodEnd: end, month: b.month, year: b.year, templateId: b.templateId, workingDaysOverride: b.workingDays, holidayPaid: b.holidayPaid };
  }

  private currentAssignment(ctx: RequestCtx, category: Category, personId: string) {
    const f = category === 'DRIVER' ? 'driverId' : category === 'EMPLOYEE' ? 'employeeId' : 'supervisorId';
    return this.prisma.salaryAssignment.findFirst({ where: { companyId: ctx.companyId, deletedAt: null, category, [f]: personId }, orderBy: { effectiveFrom: 'desc' } });
  }

  /** "Seed Defaults": standard components + one template per category (skips existing codes/names) */
  @Post('components/seed-defaults')
  @Can('payroll.components', 'add')
  async seedDefaults(@Ctx() ctx: RequestCtx) {
    return seedPayrollDefaults(this.prisma, ctx.companyId, ctx.userId);
  }

  @Get('variables')
  @Can('payroll.components', 'view')
  variables() {
    return PAYROLL_VARIABLES;
  }

  /** Active people of a category with their current salary assignment */
  @Get('people')
  @Can('payroll.run', 'view')
  async people(@Ctx() ctx: RequestCtx, @Query('category') category: string) {
    const cat = CATEGORY.parse(category);
    const db = this.prisma.forTenant(ctx);
    const scope = ctx.allSites ? {} : { siteId: { in: ctx.siteIds } };
    const people =
      cat === 'DRIVER'
        ? (await db.driver.findMany({ where: { isActive: true, ...scope }, select: { id: true, fullName: true, driverCode: true, salary: true }, orderBy: { fullName: 'asc' } })).map((p) => ({ id: p.id, name: p.fullName, code: p.driverCode, salary: n(p.salary) }))
        : cat === 'EMPLOYEE'
          ? (await db.employee.findMany({ where: { isActive: true }, select: { id: true, name: true, employeeCode: true, salary: true }, orderBy: { name: 'asc' } })).map((p) => ({ id: p.id, name: p.name, code: p.employeeCode, salary: n(p.salary) }))
          : (await db.supervisor.findMany({ where: { isActive: true }, select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } })).map((p) => ({ id: p.id, name: p.name, code: p.email, salary: 0 }));
    const f = cat === 'DRIVER' ? 'driverId' : cat === 'EMPLOYEE' ? 'employeeId' : 'supervisorId';
    const asg = await db.salaryAssignment.findMany({ where: { category: cat, [f]: { in: people.map((p) => p.id) } }, include: { template: { select: { name: true } } }, orderBy: { effectiveFrom: 'desc' } });
    return people.map((p) => {
      const a = asg.find((x) => (x as any)[f] === p.id);
      return { ...p, assignment: a ? { id: a.id, templateId: a.templateId, template: a.template.name, basicMonthly: n(a.basicMonthly), effectiveFrom: a.effectiveFrom } : null };
    });
  }

  @Post('preview')
  @Can('payroll.run', 'view')
  async preview(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const b = parseBody(RunInput.extend({ personId: z.string() }), body);
    return this.wrap(calculate(this.prisma, await this.toInput(ctx, b, b.personId)));
  }

  @Post('generate')
  @Can('payroll.run', 'add')
  async generateOne(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const b = parseBody(RunInput.extend({ personId: z.string() }), body);
    const r = await this.wrap(generate(this.prisma, await this.toInput(ctx, b, b.personId), { overwrite: b.overwrite, userId: ctx.userId }));
    return { payslipId: r.payslip.id, payslipNo: r.payslip.payslipNo, net: r.calc.totals.net };
  }

  /** Bulk Generation for everyone of a category who has a salary assignment */
  @Post('bulk')
  @Can('payroll.run', 'add')
  async bulk(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const b = parseBody(RunInput.extend({ personIds: z.array(z.string()).optional() }), body);
    const people = (await this.people(ctx, b.category)).filter((p) => p.assignment && (!b.personIds || b.personIds.includes(p.id)) && (!b.templateId || p.assignment.templateId === b.templateId));
    const results = [];
    for (const p of people) {
      try {
        const r = await generate(this.prisma, await this.toInput(ctx, { ...b, templateId: undefined }, p.id), { overwrite: b.overwrite, userId: ctx.userId });
        results.push({ personId: p.id, name: p.name, ok: true, payslipNo: r.payslip.payslipNo, net: r.calc.totals.net });
      } catch (e: any) {
        results.push({ personId: p.id, name: p.name, ok: false, error: e instanceof PayrollError ? e.message : e?.response?.message ?? e.message });
      }
    }
    return { generated: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, totalNet: results.reduce((s, r: any) => s + (r.net ?? 0), 0), results };
  }

  @Get('payslips/:id')
  @Can('payroll.run', 'view')
  async payslip(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const p = await this.prisma.forTenant(ctx).payslip.findFirst({ where: { id }, include: { lines: { orderBy: { sortOrder: 'asc' } }, template: { select: { name: true } } } });
    if (!p) throw new NotFoundException('Payslip not found');
    const personId = (p.driverId ?? p.employeeId ?? p.supervisorId)!;
    return { ...p, person: await loadPerson(this.prisma, ctx.companyId, p.category, personId), netInWords: rupeesInWords(n(p.netPay)) };
  }

  @Post('payslips/:id/mark-paid')
  @Can('payroll.run', 'edit')
  async markPaid(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const p = await db.payslip.findFirst({ where: { id } });
    if (!p) throw new NotFoundException('Payslip not found');
    return db.payslip.update({ where: { id }, data: { status: p.status === 'PAID' ? 'GENERATED' : 'PAID' } });
  }

  /** History & Monthly Reports: totals per month and category */
  @Get('summary')
  @Can('payroll.run', 'view')
  async summary(@Ctx() ctx: RequestCtx, @Query('year') year: string) {
    const y = Number(year) || new Date().getFullYear();
    const g = await this.prisma.forTenant(ctx).payslip.groupBy({ by: ['month', 'category'], where: { year: y }, _sum: { grossEarnings: true, totalDeductions: true, employerContrib: true, netPay: true }, _count: { _all: true }, orderBy: { month: 'asc' } });
    return g.map((x) => ({ month: x.month, category: x.category, count: x._count._all, gross: n(x._sum.grossEarnings), deductions: n(x._sum.totalDeductions), employer: n(x._sum.employerContrib), net: n(x._sum.netPay) }));
  }

  @Get('payslips/:id/pdf')
  @Can('payroll.run', 'export')
  async payslipPdf(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Res() res: Response) {
    const p = await this.payslip(ctx, id);
    const company = await this.prisma.company.findUnique({ where: { id: ctx.companyId } });
    const money = (v: unknown) => 'Rs. ' + formatIndianNumber(n(v), 2);
    const earn = p.lines.filter((l) => l.category === 'EARNING');
    const ded = p.lines.filter((l) => l.category === 'DEDUCTION');
    const emp = p.lines.filter((l) => l.category === 'EMPLOYER_CONTRIBUTION');
    const rows = Math.max(earn.length, ded.length);
    const body: any[][] = [[{ text: 'Earnings', style: 'th' }, { text: 'Amount', style: 'th', alignment: 'right' }, { text: 'Deductions', style: 'th' }, { text: 'Amount', style: 'th', alignment: 'right' }]];
    for (let i = 0; i < rows; i++) {
      body.push([
        earn[i] ? { text: [earn[i].name, { text: `\n${earn[i].basis ?? ''}`, fontSize: 6.5, color: '#8c8c8c' }] } : '',
        earn[i] ? { text: money(earn[i].amount), alignment: 'right' } : '',
        ded[i] ? { text: [ded[i].name, { text: `\n${ded[i].basis ?? ''}`, fontSize: 6.5, color: '#8c8c8c' }] } : '',
        ded[i] ? { text: money(ded[i].amount), alignment: 'right' } : '',
      ]);
    }
    body.push([{ text: 'Gross Earnings', bold: true }, { text: money(p.grossEarnings), bold: true, alignment: 'right' }, { text: 'Total Deductions', bold: true }, { text: money(p.totalDeductions), bold: true, alignment: 'right' }]);
    const info = (k: string, v: unknown) => [{ text: k, color: '#595959' }, { text: String(v ?? '—'), bold: true }];
    const monthName = new Date(Date.UTC(p.year, p.month - 1, 1)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const content: Content[] = [
      { columns: [{ text: company?.name ?? '', style: 'company' }, { text: 'PAYSLIP', style: 'title', alignment: 'right' }] },
      { text: [company?.address ?? '', company?.gstin ? `  ·  GSTIN ${company.gstin}` : ''].join(''), fontSize: 8, color: '#8c8c8c', margin: [0, 0, 0, 10] },
      { text: `${monthName}  (${formatDate(p.periodStart)} – ${formatDate(p.periodEnd)})  ·  ${p.payslipNo}`, bold: true, margin: [0, 0, 0, 8] },
      {
        table: {
          widths: ['auto', '*', 'auto', '*'],
          body: [
            [...info('Name', p.person?.name), ...info('ID', p.person?.code)],
            [...info('Designation', p.person?.designation), ...info('Location', p.person?.location)],
            [...info('PF / UAN', p.person?.pf), ...info('ESI No', p.person?.esi)],
            [...info('Bank', p.person?.bank), ...info('Template', p.template?.name)],
            [...info('Working Days', n(p.workingDays)), ...info('Paid Days', n(p.presentDays))],
            [...info('Paid Leave / Half Days', `${n(p.paidLeaveDays)} / ${n(p.halfDays)}`), ...info('Trips / KM', p.category === 'DRIVER' ? `${p.tripCount} / ${formatIndianNumber(n(p.totalKm))}` : '—')],
          ],
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 10],
      },
      { table: { widths: ['*', 90, '*', 90], body }, layout: { fillColor: (r: number) => (r === 0 ? '#1677ff' : null), hLineColor: () => '#d9d9d9', vLineColor: () => '#d9d9d9' } },
      {
        margin: [0, 10, 0, 0],
        table: { widths: ['*', 'auto'], body: [[{ text: 'NET PAY', bold: true, fontSize: 11 }, { text: money(p.netPay), bold: true, fontSize: 11, alignment: 'right' }], [{ text: p.netInWords, italics: true, colSpan: 2, fontSize: 8 }, {}]] },
        layout: { fillColor: () => '#f0f5ff', hLineColor: () => '#bae0ff', vLineColor: () => '#bae0ff' },
      },
      emp.length ? { text: `Employer contributions (not deducted): ${emp.map((e) => `${e.name} ${money(e.amount)}`).join('  ·  ')}`, fontSize: 7.5, color: '#595959', margin: [0, 8, 0, 0] } : '',
      { text: `This is a computer-generated payslip from ${APP_NAME}.`, fontSize: 7, color: '#8c8c8c', margin: [0, 24, 0, 0] },
    ];
    const buf = await this.pdf.render({
      pageSize: 'A4',
      pageMargins: [36, 36, 36, 36],
      defaultStyle: { fontSize: 9 },
      styles: { company: { fontSize: 14, bold: true, color: '#1677ff' }, title: { fontSize: 14, bold: true }, th: { bold: true, color: '#ffffff' } },
      content,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${p.payslipNo}.pdf"`);
    res.send(buf);
  }
}

@Module({ controllers: [PayrollController], providers: [PayrollHooks] })
export class PayrollModule {}
