/**
 * Payroll engine — plain functions over a raw PrismaClient with explicit companyId filters,
 * so the API and the seed script share exactly the same calculation.
 */
import type { PrismaClient } from '@prisma/client';
import { DEFAULT_COMPONENTS, DEFAULT_TEMPLATES, evalFormula } from '@tharai/shared';

export type Category = 'DRIVER' | 'EMPLOYEE' | 'SUPERVISOR';

export interface CalcInput {
  companyId: string;
  category: Category;
  personId: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;
  month: number;
  year: number;
  templateId?: string;
  workingDaysOverride?: number;
  holidayPaid?: boolean;
}

export interface PayLine {
  code: string;
  name: string;
  category: 'EARNING' | 'DEDUCTION' | 'EMPLOYER_CONTRIBUTION';
  amount: number;
  basis: string;
  sortOrder: number;
}

export class PayrollError extends Error {}

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const d0 = (s: string) => new Date(s + 'T00:00:00.000Z');
const rupee = (v: number) => Math.round(v);
const fmt = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** Payroll period for a month given the template's cycle start day (1 = calendar month) */
export function periodFor(month: number, year: number, cycleStartDay = 1) {
  if (cycleStartDay <= 1) {
    const end = new Date(Date.UTC(year, month, 0));
    return { start: `${year}-${String(month).padStart(2, '0')}-01`, end: end.toISOString().slice(0, 10) };
  }
  const start = new Date(Date.UTC(year, month - 2, cycleStartDay));
  const end = new Date(Date.UTC(year, month - 1, cycleStartDay - 1));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

const personField = { DRIVER: 'driverId', EMPLOYEE: 'employeeId', SUPERVISOR: 'supervisorId' } as const;

export async function loadPerson(db: PrismaClient, companyId: string, category: Category, id: string) {
  const where = { id, companyId, deletedAt: null };
  if (category === 'DRIVER') {
    const p = await db.driver.findFirst({ where, select: { fullName: true, driverCode: true, bankName: true, bankAccountNo: true, epfUan: true, esiNo: true, dateOfJoining: true, site: { select: { name: true } } } });
    return p && { name: p.fullName, code: p.driverCode, designation: 'Driver', location: p.site?.name ?? '', bank: [p.bankName, p.bankAccountNo].filter(Boolean).join(' · '), pf: p.epfUan, esi: p.esiNo, doj: p.dateOfJoining };
  }
  if (category === 'EMPLOYEE') {
    const p = await db.employee.findFirst({ where, select: { name: true, employeeCode: true, designation: true, bankName: true, bankAccountNo: true, pfNo: true, esiNo: true, dateOfJoining: true, branch: { select: { name: true } } } });
    return p && { name: p.name, code: p.employeeCode, designation: p.designation ?? 'Employee', location: p.branch?.name ?? '', bank: [p.bankName, p.bankAccountNo].filter(Boolean).join(' · '), pf: p.pfNo, esi: p.esiNo, doj: p.dateOfJoining };
  }
  const p = await db.supervisor.findFirst({ where, select: { name: true, email: true, sites: { select: { site: { select: { name: true } } } } } });
  return p && { name: p.name, code: p.email, designation: 'Supervisor', location: p.sites.map((s) => s.site.name).join(', '), bank: '', pf: null, esi: null, doj: null };
}

export async function calculate(db: PrismaClient, input: CalcInput) {
  const { companyId, category, personId } = input;
  const person = await loadPerson(db, companyId, category, personId);
  if (!person) throw new PayrollError('Person not found');
  const pf = personField[category];

  const assignment = await db.salaryAssignment.findFirst({
    where: { companyId, deletedAt: null, category, [pf]: personId, effectiveFrom: { lte: d0(input.periodEnd) } },
    orderBy: { effectiveFrom: 'desc' },
  });
  if (!assignment) throw new PayrollError(`${person.name} has no salary template assigned (Run Payroll → Assign Salary Template)`);
  const templateId = input.templateId ?? assignment.templateId;
  const template = await db.payrollTemplate.findFirst({
    where: { id: templateId, companyId, deletedAt: null },
    include: { components: { include: { component: true } } },
  });
  if (!template) throw new PayrollError('Payroll template not found');
  if (template.forCategory !== category) throw new PayrollError(`Template "${template.name}" is for ${template.forCategory.toLowerCase()}s`);

  // ── attendance & trips in the period ──
  const range = { gte: d0(input.periodStart), lte: d0(input.periodEnd) };
  const att = await db.attendance.groupBy({ by: ['code'], where: { companyId, deletedAt: null, [pf]: personId, date: range }, _count: { _all: true } });
  const c = Object.fromEntries(att.map((a) => [a.code, a._count._all])) as Record<string, number>;
  let trips = 0;
  let km = 0;
  if (category === 'DRIVER') {
    const t = await db.trip.aggregate({ where: { companyId, deletedAt: null, operatedDriverId: personId, status: 'ENDED', tripDate: range }, _count: { _all: true }, _sum: { odometerKm: true, billingKm: true } });
    trips = t._count._all;
    km = Math.round(n(t._sum.odometerKm) || n(t._sum.billingKm));
  }
  const holidayPaid = input.holidayPaid ?? template.holidayPaid;
  const daysInPeriod = Math.round((d0(input.periodEnd).getTime() - d0(input.periodStart).getTime()) / 86400000) + 1;
  let sundays = 0;
  for (let i = 0; i < daysInPeriod; i++) if (new Date(d0(input.periodStart).getTime() + i * 86400000).getUTCDay() === 0) sundays++;
  const workingDays =
    input.workingDaysOverride ?? (template.dailyRateBasis === 'DAYS_22' ? 22 : template.dailyRateBasis === 'DAYS_26' ? 26 : daysInPeriod - sundays);
  const present = c.P ?? 0;
  const half = c.HD ?? 0;
  const paidLeave = c.PL ?? 0;
  const holidays = c.H ?? 0;
  const paidDays = Math.min(present + half * 0.5 + paidLeave + (holidayPaid ? holidays : 0), workingDays);
  const monthlyBasic = n(assignment.basicMonthly);

  const vars: Record<string, number> = {
    MONTHLY_BASIC: monthlyBasic,
    WORKING_DAYS: workingDays,
    PAID_DAYS: paidDays,
    PRESENT: present,
    HALF_DAYS: half,
    PAID_LEAVE: paidLeave,
    HOLIDAYS: holidays,
    ABSENT: c.A ?? 0,
    TRIPS: trips,
    KM: km,
    DAILY_RATE: workingDays ? monthlyBasic / workingDays : 0,
    GROSS: 0,
  };
  const overrides = (assignment.overrides ?? {}) as Record<string, number>;

  // ── advances to recover in this period ──
  const advances = await db.employeeAdvance.findMany({
    where: { companyId, deletedAt: null, status: 'ACTIVE', ...(category === 'DRIVER' ? { driverId: personId } : category === 'EMPLOYEE' ? { employeeId: personId } : { id: '__none__' }), recoveryStart: { lte: d0(input.periodEnd) }, approvalState: { in: ['NOT_REQUIRED', 'APPROVED'] } },
    include: { deductions: true },
  });
  const advanceBreakdown = advances
    .map((a) => {
      const out = n(a.amount) - a.deductions.reduce((s, d) => s + n(d.amount), 0);
      return { advanceId: a.id, ref: a.advanceRef, amount: Math.max(Math.min(n(a.monthlyDeduction), out), 0) };
    })
    .filter((a) => a.amount > 0);

  const lines: PayLine[] = [];
  const comps = template.components.map((tc) => ({ ...tc.component, amountOverride: tc.amountOverride, formulaOverride: tc.formulaOverride })).filter((x) => x.isActive && !x.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  for (const comp of comps) {
    let value = 0;
    let basis = '';
    const amount = overrides[comp.code] ?? (comp.amountOverride !== null ? n(comp.amountOverride) : comp.amount !== null ? n(comp.amount) : null);
    const formula = comp.formulaOverride ?? comp.formula ?? '';
    try {
      if (comp.code === 'ADV_REC') {
        value = advanceBreakdown.reduce((s, a) => s + a.amount, 0);
        basis = advanceBreakdown.length ? advanceBreakdown.map((a) => `${a.ref} ₹${fmt(a.amount)}`).join(', ') : 'No active advance';
      } else if (overrides[comp.code] !== undefined) {
        value = overrides[comp.code];
        basis = 'Fixed (assignment override)';
      } else if (comp.method === 'ATTENDANCE_BASED') {
        const base = amount ?? monthlyBasic;
        value = workingDays ? (base * paidDays) / workingDays : 0;
        basis = `₹${fmt(base)} × ${paidDays}/${workingDays} days`;
      } else if (comp.method === 'FIXED') {
        value = amount ?? 0;
        basis = 'Fixed';
      } else if (comp.method === 'TRIP_KM_BASED') {
        const qty = formula.trim().toUpperCase() === 'KM' ? km : trips;
        value = (amount ?? 0) * qty;
        basis = `₹${fmt(amount ?? 0)} × ${qty} ${formula.trim().toUpperCase() === 'KM' ? 'km' : 'trips'}`;
      } else if (comp.method === 'FORMULA') {
        value = evalFormula(formula, vars);
        basis = formula;
      } else if (comp.method === 'SLAB') {
        const base = formula ? evalFormula(formula, vars) : vars.GROSS;
        const slabs = (comp.slabs ?? []) as { from: number; to: number | null; amount?: number; pct?: number }[];
        const s = slabs.find((x) => base >= n(x.from) && (x.to === null || x.to === undefined || base <= n(x.to)));
        value = s ? (s.amount !== undefined && s.amount !== null ? n(s.amount) : (base * n(s.pct)) / 100) : 0;
        basis = s ? `Slab ₹${fmt(n(s.from))}–${s.to ? '₹' + fmt(n(s.to)) : '∞'} on ₹${fmt(base)}` : `No slab for ₹${fmt(base)}`;
      }
    } catch (e: any) {
      throw new PayrollError(`Component ${comp.code}: ${e.message}`);
    }
    value = Math.max(rupee(value), 0);
    vars[comp.code.toUpperCase()] = value;
    if (comp.category === 'EARNING') vars.GROSS += value;
    lines.push({ code: comp.code, name: comp.name, category: comp.category, amount: value, basis, sortOrder: comp.sortOrder });
  }

  const gross = lines.filter((l) => l.category === 'EARNING').reduce((s, l) => s + l.amount, 0);
  const deductions = lines.filter((l) => l.category === 'DEDUCTION').reduce((s, l) => s + l.amount, 0);
  const employer = lines.filter((l) => l.category === 'EMPLOYER_CONTRIBUTION').reduce((s, l) => s + l.amount, 0);
  return {
    person,
    template: { id: template.id, name: template.name, dailyRateBasis: template.dailyRateBasis },
    assignment: { id: assignment.id, basicMonthly: monthlyBasic },
    period: { start: input.periodStart, end: input.periodEnd, month: input.month, year: input.year },
    attendance: { workingDays, paidDays, present, halfDays: half, paidLeave, holidays, absent: c.A ?? 0, weekOff: c.WO ?? 0, trips, km },
    lines,
    advances: advanceBreakdown,
    totals: { gross, deductions, employer, net: Math.max(gross - deductions, 0) },
  };
}

export type CalcResult = Awaited<ReturnType<typeof calculate>>;

/** Save a payslip (and advance recoveries). Throws if one exists for the period unless overwrite. */
export async function generate(db: PrismaClient, input: CalcInput, opts: { overwrite?: boolean; userId?: string } = {}) {
  const pf = personField[input.category];
  const existing = await db.payslip.findFirst({
    where: { companyId: input.companyId, deletedAt: null, [pf]: input.personId, periodStart: d0(input.periodStart), periodEnd: d0(input.periodEnd) },
  });
  if (existing && !opts.overwrite) throw new PayrollError(`Payslip ${existing.payslipNo} already exists for this period (tick "Overwrite" to regenerate)`);
  if (existing?.status === 'PAID') throw new PayrollError(`Payslip ${existing.payslipNo} is already marked paid and cannot be regenerated`);
  const calc = await calculate(db, input);

  return db.$transaction(async (tx) => {
    let payslipNo: string;
    if (existing) {
      payslipNo = existing.payslipNo;
      await tx.advanceDeduction.deleteMany({ where: { payslipId: existing.id } });
      await tx.payslipLine.deleteMany({ where: { payslipId: existing.id } });
      await tx.payslip.delete({ where: { id: existing.id } });
    } else {
      const key = `PS-${input.year}${String(input.month).padStart(2, '0')}`;
      const seq = await tx.sequence.upsert({ where: { companyId_key: { companyId: input.companyId, key } }, create: { companyId: input.companyId, key, next: 2 }, update: { next: { increment: 1 } } });
      payslipNo = `${key}-${String(seq.next - 1).padStart(4, '0')}`;
    }
    const slip = await tx.payslip.create({
      data: {
        companyId: input.companyId, payslipNo, category: input.category, [pf]: input.personId, templateId: calc.template.id,
        periodStart: d0(input.periodStart), periodEnd: d0(input.periodEnd), month: input.month, year: input.year,
        workingDays: calc.attendance.workingDays, presentDays: calc.attendance.paidDays, paidLeaveDays: calc.attendance.paidLeave, halfDays: calc.attendance.halfDays, holidayDays: calc.attendance.holidays,
        tripCount: calc.attendance.trips, totalKm: calc.attendance.km, grossEarnings: calc.totals.gross, totalDeductions: calc.totals.deductions, employerContrib: calc.totals.employer, netPay: calc.totals.net,
        status: 'GENERATED', inputs: { attendance: calc.attendance, basicMonthly: calc.assignment.basicMonthly, template: calc.template.name } as any, createdById: opts.userId, updatedById: opts.userId,
        lines: { create: calc.lines.map((l) => ({ code: l.code, name: l.name, category: l.category, amount: l.amount, basis: l.basis.slice(0, 500), sortOrder: l.sortOrder })) },
      },
    });
    for (const a of calc.advances) {
      await tx.advanceDeduction.create({ data: { advanceId: a.advanceId, payslipId: slip.id, deductDate: d0(input.periodEnd), amount: a.amount } });
      const adv = await tx.employeeAdvance.findUnique({ where: { id: a.advanceId }, include: { deductions: true } });
      if (adv && adv.deductions.reduce((s, d) => s + n(d.amount), 0) >= n(adv.amount) - 0.005) await tx.employeeAdvance.update({ where: { id: adv.id }, data: { status: 'CLOSED' } });
    }
    return { payslip: slip, calc };
  });
}

/** Indian-style amount in words: 1,23,456 → "One Lakh Twenty Three Thousand Four Hundred Fifty Six" */
export function rupeesInWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x: number) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ' ' + ones[x % 10] : ''}`);
  const three = (x: number) => `${x >= 100 ? ones[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : ''}${x % 100 ? two(x % 100) : ''}`;
  let v = Math.round(amount);
  if (v === 0) return 'Zero Rupees Only';
  const parts: string[] = [];
  const crore = Math.floor(v / 1e7);
  v %= 1e7;
  const lakh = Math.floor(v / 1e5);
  v %= 1e5;
  const thousand = Math.floor(v / 1000);
  v %= 1000;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (v) parts.push(three(v));
  return `${parts.join(' ')} Rupees Only`;
}

/** Shared by the API "Seed Defaults" button and the seed script */
export async function seedPayrollDefaults(prisma: PrismaClient, companyId: string, userId?: string) {
  let components = 0;
  let templates = 0;
  for (const c of DEFAULT_COMPONENTS) {
    const ex = await prisma.payrollComponent.findFirst({ where: { companyId, code: c.code, deletedAt: null } });
    if (ex) continue;
    await prisma.payrollComponent.create({ data: { companyId, code: c.code, name: c.name, category: c.category, method: c.method, amount: c.amount ?? null, formula: c.formula ?? null, slabs: c.slabs ?? undefined, sortOrder: c.sortOrder, createdById: userId } });
    components++;
  }
  const all = await prisma.payrollComponent.findMany({ where: { companyId, deletedAt: null } });
  for (const t of DEFAULT_TEMPLATES) {
    const ex = await prisma.payrollTemplate.findFirst({ where: { companyId, name: t.name, deletedAt: null } });
    if (ex) continue;
    await prisma.payrollTemplate.create({
      data: {
        companyId, name: t.name, forCategory: t.forCategory, dailyRateBasis: t.dailyRateBasis, cycleStartDay: 1, holidayPaid: true, createdById: userId,
        components: { create: t.codes.map((code) => all.find((c: any) => c.code === code)).filter(Boolean).map((c: any) => ({ componentId: c.id })) },
      },
    });
    templates++;
  }
  return { components, templates };
}

