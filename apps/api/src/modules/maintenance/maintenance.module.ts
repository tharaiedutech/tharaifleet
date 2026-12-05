import { BadRequestException, Body, Controller, Get, Injectable, Logger, Module, NotFoundException, OnModuleDestroy, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { formatVehicleNo, todayIST } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService, type TenantClient } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { dateOnly, istDayStart } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { paymentStatus } from '../fuel/fuel.module';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** PM status from next-due KM/date vs current odometer/today (due soon = within 500 km or 7 days) */
export function pmStatus(nextKm: number | null, nextDate: string | null, odo: number, today: string): 'OK' | 'DUE_SOON' | 'OVERDUE' {
  if ((nextKm !== null && odo >= nextKm) || (nextDate !== null && today >= nextDate)) return 'OVERDUE';
  const soonDate = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  if ((nextKm !== null && nextKm - odo <= 500) || (nextDate !== null && nextDate <= soonDate)) return 'DUE_SOON';
  return 'OK';
}

function pmNext(rule: { lastServiceKm: any; lastServiceDate: any; intervalKm: any; intervalDays: any }) {
  const nextDueKm = rule.intervalKm && rule.lastServiceKm !== null && rule.lastServiceKm !== undefined ? n(rule.lastServiceKm) + n(rule.intervalKm) : null;
  const nextDueDate = rule.intervalDays && rule.lastServiceDate ? new Date(new Date(rule.lastServiceDate).getTime() + n(rule.intervalDays) * 86400000) : null;
  return { nextDueKm, nextDueDate };
}

/** Line items → amounts + total (works for nested create / deleteMany+create payloads) */
function priceItems(data: any): number | null {
  const rows = data.items?.create;
  if (!rows) return null;
  let total = 0;
  data.items.create = rows.map((r: any) => {
    const amount = r2(n(r.qty) * n(r.rate));
    total += amount;
    return { ...r, amount };
  });
  return r2(total);
}

async function recomputePm(db: TenantClient | PrismaService, companyId?: string) {
  const today = todayIST();
  const rules = await (db as any).pmRule.findMany({ where: { isActive: true, deletedAt: null, ...(companyId ? { companyId } : {}) }, include: { vehicle: { select: { currentOdometer: true } } } });
  let changed = 0;
  for (const r of rules) {
    const s = pmStatus(r.nextDueKm === null ? null : n(r.nextDueKm), r.nextDueDate ? iso(r.nextDueDate) : null, n(r.vehicle.currentOdometer), today);
    if (s !== r.status) {
      await (db as any).pmRule.update({ where: { id: r.id }, data: { status: s } });
      changed++;
    }
  }
  return changed;
}

@Injectable()
class MaintenanceHooks implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private log = new Logger('PM');
  constructor(
    private hooks: HooksRegistry,
    private prisma: PrismaService,
  ) {}

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  onModuleInit() {
    // refresh PM statuses now and hourly (odometers move as trips/fuel are entered)
    const run = () => recomputePm(this.prisma).then((c) => c && this.log.log(`PM statuses updated: ${c}`)).catch((e) => this.log.warn(e.message));
    setTimeout(run, 5000);
    this.timer = setInterval(run, 3600_000);

    this.hooks.register('maintenance-bills', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const priced = priceItems(data);
        if (!existing && (!data.items?.create || !data.items.create.length)) throw new BadRequestException({ message: 'Add at least one line item', errors: { items: 'Required' } });
        const total = priced ?? n(existing?.total);
        data.total = total;
        const paid = n(m.paidAmount);
        if (paid > total + 0.005) throw new BadRequestException({ message: 'Paid is more than the bill total', errors: { paidAmount: 'Cannot exceed total' } });
        data.balanceDue = r2(total - paid);
        data.paymentStatus = paymentStatus(total, paid);
        if (m.odometer && m.vehicleId) await db.vehicle.updateMany({ where: { id: m.vehicleId, OR: [{ currentOdometer: null }, { currentOdometer: { lt: m.odometer } }] }, data: { currentOdometer: m.odometer } });
      },
      detailInclude: { items: true },
    });

    this.hooks.register('pm-rules', {
      include: { vehicle: { select: { regNo: true, currentOdometer: true } } },
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (!m.intervalKm && !m.intervalDays) throw new BadRequestException({ message: 'Give an interval in KM, days, or both', errors: { intervalKm: 'Required (or interval days)' } });
        Object.assign(data, pmNext(m));
        const v = await db.vehicle.findFirst({ where: { id: m.vehicleId }, select: { currentOdometer: true } });
        data.status = pmStatus(data.nextDueKm, data.nextDueDate ? iso(data.nextDueDate) : null, n(v?.currentOdometer), todayIST());
      },
      decorate(rows) {
        const today = todayIST();
        for (const r of rows) {
          r.currentKm = n(r.vehicle?.currentOdometer);
          r.status = pmStatus(r.nextDueKm ?? null, r.nextDueDate ? String(r.nextDueDate).slice(0, 10) : null, r.currentKm, today);
          r.kmToGo = r.nextDueKm !== null && r.nextDueKm !== undefined ? Math.round(r.nextDueKm - r.currentKm) : null;
        }
      },
    });

    this.hooks.register('incidents', {
      beforeSave(_h, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (!existing) data.status ??= 'OPEN';
        if (m.status === 'RESOLVED') {
          if (!m.resolvedAt) data.resolvedAt = new Date();
          if (m.downtimeHrs == null) data.downtimeHrs = r2(Math.max((new Date(data.resolvedAt ?? m.resolvedAt).getTime() - new Date(m.reportedOn).getTime()) / 3600000, 0));
        }
      },
    });

    this.hooks.register('job-cards', {
      detailInclude: { items: true, bill: { select: { id: true, billNo: true, total: true } } },
      include: { items: { select: { amount: true } } },
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (!existing) data.status = 'OPEN';
        if (existing && ['CLOSED'].includes(existing.status)) throw new BadRequestException('Closed job cards cannot be edited');
        priceItems(data);
        if (m.source === 'PM') {
          if (!m.pmRuleId) throw new BadRequestException({ message: 'Select the PM rule', errors: { pmRuleId: 'Required for PM job cards' } });
          const r = await db.pmRule.findFirst({ where: { id: m.pmRuleId } });
          if (r?.vehicleId !== m.vehicleId) throw new BadRequestException({ message: 'PM rule is for another vehicle', errors: { pmRuleId: 'Different vehicle' } });
        } else data.pmRuleId = null;
        if (m.source === 'BREAKDOWN') {
          if (!m.incidentId) throw new BadRequestException({ message: 'Select the incident', errors: { incidentId: 'Required for breakdown job cards' } });
          const i = await db.incident.findFirst({ where: { id: m.incidentId } });
          if (i?.vehicleId !== m.vehicleId) throw new BadRequestException({ message: 'Incident is for another vehicle', errors: { incidentId: 'Different vehicle' } });
        } else data.incidentId = null;
      },
      async afterSave({ db }, row, _x, existing) {
        if (!existing && row.incidentId) await db.incident.update({ where: { id: row.incidentId }, data: { status: 'JOB_CARD' } });
      },
      decorate(rows) {
        for (const r of rows) {
          r.estimate = r2((r.items ?? []).reduce((s: number, i: any) => s + n(i.amount), 0));
          if (!Array.isArray(r.items) || r.items.every((i: any) => !i.description)) delete r.items;
        }
      },
    });

    this.hooks.register('warranties', {
      detailInclude: { claims: { orderBy: { claimDate: 'asc' } } },
      include: { claims: { select: { amount: true, approvedAmount: true, status: true } } },
      beforeSave(_h, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (new Date(m.endDate) < new Date(m.startDate)) throw new BadRequestException({ message: 'End date is before start date', errors: { endDate: 'Must be after start' } });
        if (m.status !== 'VOID') data.status = iso(new Date(m.endDate)) < todayIST() ? 'EXPIRED' : 'ACTIVE';
      },
      decorate(rows) {
        for (const r of rows) {
          const c = r.claims ?? [];
          if (Array.isArray(c) && c.length && c[0].claimNo === undefined) {
            r.claimsSummary = `${c.length} claim(s) · ₹${Math.round(c.reduce((s: number, x: any) => s + n(x.approvedAmount), 0)).toLocaleString('en-IN')} approved`;
            delete r.claims;
          } else r.claimsSummary = c.length ? `${c.length} claim(s)` : '—';
        }
      },
    });
  }
}

const NEXT: Record<string, string[]> = { OPEN: ['IN_PROGRESS', 'COMPLETED'], IN_PROGRESS: ['COMPLETED', 'OPEN'], COMPLETED: ['CLOSED', 'IN_PROGRESS'], CLOSED: [] };

@Controller('maintenance')
class MaintenanceController {
  constructor(
    private prisma: PrismaService,
    private seq: SequenceService,
  ) {}

  @Post('jobcards/:id/status')
  @Can('maintenance.jobcards', 'edit')
  async status(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CLOSED']), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), odometer: z.number().min(0).optional() }), body);
    const db = this.prisma.forTenant(ctx);
    const jc = await db.jobCard.findFirst({ where: { id }, include: { vehicle: { select: { currentOdometer: true } } } });
    if (!jc) throw new NotFoundException('Job card not found');
    if (!NEXT[jc.status].includes(p.status)) throw new BadRequestException(`Cannot move from ${jc.status} to ${p.status}`);
    const data: any = { status: p.status };
    if (p.status === 'COMPLETED') {
      data.endDate = dateOnly(p.endDate ?? todayIST());
      if (p.odometer !== undefined) data.odometer = p.odometer;
      const km = p.odometer ?? (jc.odometer !== null ? n(jc.odometer) : n(jc.vehicle.currentOdometer));
      if (jc.pmRuleId) {
        const rule = await db.pmRule.findFirst({ where: { id: jc.pmRuleId } });
        if (rule) {
          const upd = { lastServiceKm: km, lastServiceDate: data.endDate };
          const next = pmNext({ ...rule, ...upd });
          await db.pmRule.update({ where: { id: rule.id }, data: { ...upd, ...next, status: pmStatus(next.nextDueKm, next.nextDueDate ? iso(next.nextDueDate) : null, n(jc.vehicle.currentOdometer), todayIST()) } });
        }
      }
      if (jc.incidentId) {
        const inc = await db.incident.findFirst({ where: { id: jc.incidentId } });
        if (inc) await db.incident.update({ where: { id: inc.id }, data: { status: 'RESOLVED', resolvedAt: new Date(), downtimeHrs: inc.downtimeHrs ?? r2((Date.now() - inc.reportedOn.getTime()) / 3600000) } });
      }
    }
    return db.jobCard.update({ where: { id }, data });
  }

  /** Raise the maintenance bill from a completed job card's parts & labour */
  @Post('jobcards/:id/bill')
  @Can('maintenance.bills', 'add')
  async bill(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ billNo: z.string().optional(), paymentType: z.string().default('Credit'), paidAmount: z.number().min(0).default(0), vendorId: z.string().optional() }), body);
    const db = this.prisma.forTenant(ctx);
    const jc = await db.jobCard.findFirst({ where: { id }, include: { items: true, bill: true, pmRule: true } });
    if (!jc) throw new NotFoundException('Job card not found');
    if (jc.bill) throw new BadRequestException(`Bill ${jc.bill.billNo ?? ''} already raised for this job card`);
    if (!['COMPLETED', 'CLOSED'].includes(jc.status)) throw new BadRequestException('Complete the job card first');
    if (!jc.items.length) throw new BadRequestException('Job card has no parts or labour');
    const vendorId = p.vendorId ?? jc.vendorId;
    if (!vendorId) throw new BadRequestException('Select the vendor / workshop');
    const total = r2(jc.items.reduce((s, i) => s + n(i.amount), 0));
    if (p.paidAmount > total) throw new BadRequestException('Paid is more than the total');
    return db.maintenanceBill.create({
      data: {
        companyId: ctx.companyId, entryDate: dateOnly(todayIST())!, billNo: p.billNo, billDate: jc.endDate, vendorId, workshop: jc.workshop, vehicleId: jc.vehicleId, odometer: jc.odometer,
        kind: jc.source === 'PM' ? 'PREVENTIVE' : jc.source === 'BREAKDOWN' ? 'CORRECTIVE' : 'CORRECTIVE', jobCardId: jc.id, paymentType: p.paymentType,
        paymentStatus: paymentStatus(total, p.paidAmount), total, paidAmount: p.paidAmount, balanceDue: r2(total - p.paidAmount), remarks: `From job card ${jc.jobCardNo}`,
        items: { create: jc.items.map((i) => ({ itemType: i.itemType, description: i.description, qty: i.qty, rate: i.rate, amount: i.amount })) },
      },
    });
  }

  private async newJobCard(ctx: RequestCtx, data: any) {
    return this.prisma.forTenant(ctx).jobCard.create({ data: { companyId: ctx.companyId, jobCardNo: await this.seq.code(ctx.companyId, 'JC'), status: 'OPEN', startDate: dateOnly(todayIST())!, ...data } });
  }

  @Post('pm/:id/job-card')
  @Can('maintenance.jobcards', 'add')
  async pmJobCard(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const r = await this.prisma.forTenant(ctx).pmRule.findFirst({ where: { id }, include: { vehicle: { select: { currentOdometer: true } } } });
    if (!r) throw new NotFoundException('PM rule not found');
    const open = await this.prisma.forTenant(ctx).jobCard.findFirst({ where: { pmRuleId: id, status: { in: ['OPEN', 'IN_PROGRESS'] } } });
    if (open) throw new BadRequestException(`Job card ${open.jobCardNo} is already open for this service`);
    return this.newJobCard(ctx, { vehicleId: r.vehicleId, source: 'PM', pmRuleId: r.id, description: r.service, odometer: r.vehicle.currentOdometer });
  }

  @Post('incidents/:id/job-card')
  @Can('maintenance.jobcards', 'add')
  async incidentJobCard(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const i = await db.incident.findFirst({ where: { id }, include: { vehicle: { select: { currentOdometer: true } } } });
    if (!i) throw new NotFoundException('Incident not found');
    const open = await db.jobCard.findFirst({ where: { incidentId: id, status: { in: ['OPEN', 'IN_PROGRESS'] } } });
    if (open) throw new BadRequestException(`Job card ${open.jobCardNo} is already open for this incident`);
    const jc = await this.newJobCard(ctx, { vehicleId: i.vehicleId, source: 'BREAKDOWN', incidentId: i.id, description: i.issue, odometer: i.vehicle.currentOdometer });
    await db.incident.update({ where: { id }, data: { status: 'JOB_CARD' } });
    return jc;
  }

  /** "Mark serviced" on a PM rule without a job card */
  @Post('pm/:id/serviced')
  @Can('maintenance.pm', 'edit')
  async serviced(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), km: z.number().min(0) }), body);
    const db = this.prisma.forTenant(ctx);
    const r = await db.pmRule.findFirst({ where: { id }, include: { vehicle: { select: { currentOdometer: true } } } });
    if (!r) throw new NotFoundException('PM rule not found');
    const upd = { lastServiceKm: p.km, lastServiceDate: dateOnly(p.date)! };
    const next = pmNext({ ...r, ...upd });
    return db.pmRule.update({ where: { id }, data: { ...upd, ...next, status: pmStatus(next.nextDueKm, next.nextDueDate ? iso(next.nextDueDate) : null, n(r.vehicle.currentOdometer), todayIST()) } });
  }

  @Post('pm/refresh')
  @Can('maintenance.pm', 'view')
  async refresh(@Ctx() ctx: RequestCtx) {
    return { changed: await recomputePm(this.prisma, ctx.companyId) };
  }

  @Get('dashboard')
  @Can('maintenance.dashboard', 'view')
  async dashboard(@Ctx() ctx: RequestCtx, @Query('vehicleType') vehicleType?: string, @Query('kind') kind?: string) {
    const db = this.prisma.forTenant(ctx);
    const today = todayIST();
    const mStart = today.slice(0, 8) + '01';
    const pmStart = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 2, 1)).toISOString().slice(0, 10);
    const pmEnd = new Date(Date.parse(mStart) - 86400000).toISOString().slice(0, 10);
    const vWhere = { ...(vehicleType ? { vehicleType } : {}), ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) };
    const billWhere = (from: string, to: string) => ({ entryDate: { gte: dateOnly(from)!, lte: dateOnly(to)! }, vehicle: vWhere, ...(kind ? { kind: kind as any } : {}) });
    const sumBy = async (from: string, to: string) => {
      const g = await db.maintenanceBill.groupBy({ by: ['kind'], where: billWhere(from, to), _sum: { total: true } });
      const get = (k: string) => n(g.find((x) => x.kind === k)?._sum.total);
      return { total: g.reduce((s, x) => s + n(x._sum.total), 0), preventive: get('PREVENTIVE'), corrective: get('CORRECTIVE') + get('ACCIDENT') };
    };
    const [cur, prev, pm, incidents, items, recentBills, recentJobs, fleetCount] = await Promise.all([
      sumBy(mStart, today),
      sumBy(pmStart, pmEnd),
      db.pmRule.findMany({ where: { isActive: true, status: { in: ['DUE_SOON', 'OVERDUE'] }, vehicle: vWhere }, include: { vehicle: { select: { regNo: true, currentOdometer: true } } }, orderBy: { nextDueKm: 'asc' }, take: 15 }),
      db.incident.findMany({ where: { reportedOn: { gte: istDayStart(new Date(Date.parse(today) - 90 * 86400000).toISOString().slice(0, 10)) }, vehicle: vWhere }, include: { vehicle: { select: { regNo: true } } }, orderBy: { reportedOn: 'desc' } }),
      this.prisma.maintenanceBillItem.findMany({ where: { itemType: 'PART', bill: { companyId: ctx.companyId, deletedAt: null, entryDate: { gte: dateOnly(new Date(Date.parse(today) - 90 * 86400000).toISOString().slice(0, 10))! }, vehicle: vWhere } }, select: { description: true, qty: true, amount: true } }),
      db.maintenanceBill.findMany({ where: { vehicle: vWhere }, include: { vehicle: { select: { regNo: true } }, vendor: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 8 }),
      db.jobCard.findMany({ where: { vehicle: vWhere }, include: { vehicle: { select: { regNo: true } } }, orderBy: { updatedAt: 'desc' }, take: 8 }),
      db.vehicle.count({ where: { isActive: true, ...vWhere } }),
    ]);
    const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
    // recurring issues: same vehicle with ≥2 incidents in 90 days
    const byVeh = new Map<string, { vehicle: string; count: number; issues: string[] }>();
    incidents.forEach((i) => {
      const k = i.vehicleId;
      const v = byVeh.get(k) ?? { vehicle: formatVehicleNo(i.vehicle.regNo), count: 0, issues: [] };
      v.count++;
      v.issues.push(i.issue);
      byVeh.set(k, v);
    });
    const parts: Record<string, { part: string; qty: number; cost: number }> = {};
    items.forEach((i) => {
      parts[i.description] ??= { part: i.description, qty: 0, cost: 0 };
      parts[i.description].qty += n(i.qty);
      parts[i.description].cost += n(i.amount);
    });
    const downHrs = incidents.reduce((s, i) => s + n(i.downtimeHrs), 0);
    return {
      kpis: {
        total: { value: Math.round(cur.total), prev: Math.round(prev.total), delta: delta(cur.total, prev.total) },
        preventive: { value: Math.round(cur.preventive), prev: Math.round(prev.preventive), delta: delta(cur.preventive, prev.preventive) },
        corrective: { value: Math.round(cur.corrective), prev: Math.round(prev.corrective), delta: delta(cur.corrective, prev.corrective) },
        downtimePct: fleetCount ? r2((downHrs / (fleetCount * 90 * 24)) * 100) : 0,
        downtimeHrs: Math.round(downHrs),
        openIncidents: incidents.filter((i) => i.status !== 'RESOLVED').length,
      },
      upcoming: pm.map((r) => ({ id: r.id, vehicle: formatVehicleNo(r.vehicle.regNo), service: r.service, nextDueKm: r.nextDueKm === null ? null : n(r.nextDueKm), currentKm: n(r.vehicle.currentOdometer), kmToGo: r.nextDueKm === null ? null : Math.round(n(r.nextDueKm) - n(r.vehicle.currentOdometer)), nextDueDate: r.nextDueDate, status: r.status })),
      breakdowns: incidents.filter((i) => i.nature === 'BREAKDOWN').slice(0, 8).map((i) => ({ id: i.id, vehicle: formatVehicleNo(i.vehicle.regNo), issue: i.issue, reportedOn: i.reportedOn, severity: i.severity, status: i.status, downtimeHrs: n(i.downtimeHrs) })),
      accidents: incidents.filter((i) => i.nature === 'ACCIDENT').map((i) => ({ id: i.id, vehicle: formatVehicleNo(i.vehicle.regNo), issue: i.issue, reportedOn: i.reportedOn, location: i.location, status: i.status })),
      recurring: [...byVeh.values()].filter((v) => v.count >= 2).sort((a, b) => b.count - a.count),
      parts: Object.values(parts).sort((a, b) => b.cost - a.cost).slice(0, 10).map((p) => ({ ...p, cost: Math.round(p.cost) })),
      activity: [
        ...recentBills.map((b) => ({ at: b.createdAt, text: `Bill ${b.billNo ?? ''} · ${formatVehicleNo(b.vehicle.regNo)} · ${b.vendor.name}`, amount: n(b.total), type: 'bill' })),
        ...recentJobs.map((j) => ({ at: j.updatedAt, text: `Job card ${j.jobCardNo} · ${formatVehicleNo(j.vehicle.regNo)} · ${j.status.replace('_', ' ').toLowerCase()}`, amount: null, type: 'job' })),
      ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 12),
    };
  }
}

@Module({ controllers: [MaintenanceController], providers: [MaintenanceHooks] })
export class MaintenanceModule {}

