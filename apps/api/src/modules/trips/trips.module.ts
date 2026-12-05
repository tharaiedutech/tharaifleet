import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Patch, Post, Query } from '@nestjs/common';
import { formatVehicleNo, todayIST, TRIP_CALENDAR } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { monthDays } from '../attendance/attendance.module';
import { gpsKmFor } from '../gps/gps.module';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** IST wall-clock "06:30" on a date → UTC instant */
const istAt = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);

/** Trip number per IST day: TRP-20261204-0007 */
export async function nextTripNo(seq: SequenceService, companyId: string, tripDate: Date) {
  const ymd = tripDate.toISOString().slice(0, 10).replace(/-/g, '');
  return seq.code(companyId, `TRP-${ymd}`);
}

@Injectable()
class TripHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private seq: SequenceService,
  ) {}

  onModuleInit() {
    const seq = this.seq;

    this.hooks.register('trips', {
      async beforeSave({ db, ctx }, data, _x, existing) {
        const merged = { ...(existing ?? {}), ...data };
        if (!existing) {
          data.status ??= 'SCHEDULED';
          data.tripNo = await nextTripNo(seq, ctx.companyId, data.tripDate);
          data.assignedVehicleId ??= data.operatedVehicleId ?? null;
          data.assignedDriverId ??= data.operatedDriverId ?? null;
          data.operatedVehicleId ??= data.assignedVehicleId ?? null;
          data.operatedDriverId ??= data.assignedDriverId ?? null;
        }
        if ('routeId' in data && data.routeId) {
          const r = await db.route.findFirst({ where: { id: data.routeId } });
          if (!r) throw new BadRequestException('Route not found');
          if (r.siteId !== merged.siteId) throw new BadRequestException({ message: 'Route does not belong to the selected site', errors: { routeId: 'Route is from another site' } });
          data.routeName = r.name;
          data.routeCode = r.code;
          if (merged.freezeKm === null || merged.freezeKm === undefined) data.freezeKm = r.freezeKm;
          if (!merged.shiftCode) data.shiftCode = r.shiftCode;
        }
        const s = n(merged.startOdometer);
        const e = n(merged.endOdometer);
        if (merged.startOdometer != null && merged.endOdometer != null) {
          if (e < s) throw new BadRequestException({ message: 'End odometer is less than start odometer', errors: { endOdometer: 'Must be ≥ start odometer' } });
          if (e - s > 1500) throw new BadRequestException({ message: 'Trip distance over 1,500 km — please check the odometer', errors: { endOdometer: 'Check the reading' } });
          data.odometerKm = Math.round((e - s) * 10) / 10;
        }
        if (merged.status === 'ENDED' && (merged.billingKm === null || merged.billingKm === undefined)) {
          const km = data.odometerKm ?? merged.odometerKm;
          if (km != null || merged.freezeKm != null) data.billingKm = Math.max(n(km), n(merged.freezeKm));
        }
        if (merged.scheduledEnd && merged.scheduledStart && new Date(merged.scheduledEnd) < new Date(merged.scheduledStart)) {
          throw new BadRequestException({ message: 'Scheduled end is before start', errors: { scheduledEnd: 'Must be after start' } });
        }
      },
      async afterSave({ db }, row) {
        if (row.operatedVehicleId && row.endOdometer) {
          await db.vehicle.updateMany({ where: { id: row.operatedVehicleId, OR: [{ currentOdometer: null }, { currentOdometer: { lt: row.endOdometer } }] }, data: { currentOdometer: row.endOdometer } });
        }
      },
      async decorate(rows, { db }) {
        const ids = [...new Set(rows.map((r) => r.createdById).filter(Boolean))];
        if (!ids.length) return;
        const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
        const m = new Map(users.map((u) => [u.id, u.name]));
        for (const r of rows) r.createdByName = m.get(r.createdById) ?? '';
      },
    });

    this.hooks.register('route-templates', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        for (const k of ['startTime', 'endTime'] as const)
          if (data[k] !== undefined && !HHMM.test(String(data[k]))) throw new BadRequestException({ message: `${k === 'startTime' ? 'Start' : 'End'} time must be HH:MM (24h)`, errors: { [k]: 'Use HH:MM, e.g. 06:30' } });
        if (m.startTime && m.endTime && m.endTime <= m.startTime) throw new BadRequestException({ message: 'End time must be after start time', errors: { endTime: 'Must be after start time' } });
        if (data.routeId) {
          const r = await db.route.findFirst({ where: { id: data.routeId } });
          if (!r || r.siteId !== m.siteId) throw new BadRequestException({ message: 'Route does not belong to the selected site', errors: { routeId: 'Route is from another site' } });
          if (m.freezeKm == null) data.freezeKm = r.freezeKm;
          if (!m.shiftCode) data.shiftCode = r.shiftCode;
        }
      },
    });
  }
}

@Injectable()
export class TripsService {
  constructor(
    private prisma: PrismaService,
    private seq: SequenceService,
  ) {}

  private siteScope(ctx: RequestCtx, siteId?: string) {
    if (siteId) {
      if (!ctx.allSites && !ctx.siteIds.includes(siteId)) throw new BadRequestException('Site outside your scope');
      return { siteId };
    }
    return ctx.allSites ? {} : { siteId: { in: ctx.siteIds } };
  }

  private async getTrip(ctx: RequestCtx, id: string) {
    const t = await this.prisma.forTenant(ctx).trip.findFirst({ where: { id, ...this.siteScope(ctx) } });
    if (!t) throw new NotFoundException('Trip not found');
    return t;
  }

  // ───── trip actions (used by list, planning and supervisor phone view) ─────
  async start(ctx: RequestCtx, id: string, b: { odometer?: number; at?: string }) {
    const t = await this.getTrip(ctx, id);
    if (t.status !== 'SCHEDULED') throw new BadRequestException(`Trip is already ${t.status.toLowerCase()}`);
    return this.prisma.forTenant(ctx).trip.update({ where: { id }, data: { status: 'STARTED', actualStart: b.at ? new Date(b.at) : new Date(), startOdometer: b.odometer ?? t.startOdometer } });
  }

  async end(ctx: RequestCtx, id: string, b: { odometer?: number; at?: string; billingKm?: number; tollsCrossed?: number }) {
    const t = await this.getTrip(ctx, id);
    if (t.status === 'ENDED') throw new BadRequestException('Trip already ended');
    if (t.status === 'CANCELLED' || t.status === 'NOT_OPERATED') throw new BadRequestException('Trip was not operated');
    const start = t.startOdometer === null ? null : Number(t.startOdometer);
    let odometerKm: number | null = null;
    if (b.odometer !== undefined && start !== null) {
      if (b.odometer < start) throw new BadRequestException(`End odometer must be ≥ start (${start})`);
      odometerKm = Math.round((b.odometer - start) * 10) / 10;
    }
    const billingKm = b.billingKm ?? Math.max(odometerKm ?? 0, n(t.freezeKm));
    const row = await this.prisma.forTenant(ctx).trip.update({
      where: { id },
      data: {
        status: 'ENDED',
        actualStart: t.actualStart ?? (b.at ? new Date(b.at) : new Date()),
        actualEnd: b.at ? new Date(b.at) : new Date(),
        endOdometer: b.odometer ?? t.endOdometer,
        odometerKm: odometerKm ?? t.odometerKm,
        billingKm,
        tollsCrossed: b.tollsCrossed ?? t.tollsCrossed,
      },
    });
    if (row.operatedVehicleId && b.odometer) {
      await this.prisma.forTenant(ctx).vehicle.updateMany({ where: { id: row.operatedVehicleId, OR: [{ currentOdometer: null }, { currentOdometer: { lt: b.odometer } }] }, data: { currentOdometer: b.odometer } });
    }
    // GPS / map-matched KM from positions recorded during the trip (if the vehicle has a GPS feed)
    if (row.operatedVehicleId && row.actualStart && row.actualEnd) {
      const gps = await gpsKmFor(this.prisma, ctx.companyId, row.operatedVehicleId, row.actualStart, row.actualEnd).catch(() => null);
      if (gps !== null) return this.prisma.forTenant(ctx).trip.update({ where: { id }, data: { gpsKm: gps } });
    }
    return row;
  }

  async notOperated(ctx: RequestCtx, id: string, reason?: string) {
    const t = await this.getTrip(ctx, id);
    if (t.status === 'ENDED') throw new BadRequestException('Trip already ended');
    return this.prisma.forTenant(ctx).trip.update({ where: { id }, data: { status: 'NOT_OPERATED', remarks: reason ?? t.remarks } });
  }

  async assign(ctx: RequestCtx, id: string, b: { operatedVehicleId?: string | null; operatedDriverId?: string | null }) {
    const t = await this.getTrip(ctx, id);
    const db = this.prisma.forTenant(ctx);
    if (b.operatedVehicleId) {
      const v = await db.vehicle.findFirst({ where: { id: b.operatedVehicleId, isActive: true } });
      if (!v) throw new BadRequestException('Vehicle not found or inactive');
    }
    if (b.operatedDriverId) {
      const d = await db.driver.findFirst({ where: { id: b.operatedDriverId, isActive: true } });
      if (!d) throw new BadRequestException('Driver not found or inactive');
    }
    const data: any = {};
    if ('operatedVehicleId' in b) {
      data.operatedVehicleId = b.operatedVehicleId;
      if (!t.assignedVehicleId) data.assignedVehicleId = b.operatedVehicleId;
    }
    if ('operatedDriverId' in b) {
      data.operatedDriverId = b.operatedDriverId;
      if (!t.assignedDriverId) data.assignedDriverId = b.operatedDriverId;
    }
    return db.trip.update({ where: { id }, data });
  }

  // ───── Schedule trips from templates (single day or recurring) ─────
  async schedule(ctx: RequestCtx, b: { templateIds: string[]; from: string; to: string; weekdays: number[]; skipExisting: boolean }) {
    const db = this.prisma.forTenant(ctx);
    const days = (Date.parse(b.to) - Date.parse(b.from)) / 86400000;
    if (days < 0) throw new BadRequestException('"To" date is before "From" date');
    if (days > 92) throw new BadRequestException('Schedule at most 3 months at a time');
    const templates = await db.routeTemplate.findMany({ where: { id: { in: b.templateIds }, isActive: true, ...this.siteScope(ctx) }, include: { route: true } });
    if (!templates.length) throw new BadRequestException('Select at least one active template');
    let created = 0;
    let skipped = 0;
    for (let i = 0; i <= days; i++) {
      const d = new Date(Date.parse(b.from + 'T00:00:00Z') + i * 86400000);
      if (!b.weekdays.includes(d.getUTCDay())) continue;
      const iso = d.toISOString().slice(0, 10);
      for (const t of templates) {
        if (b.skipExisting) {
          const ex = await db.trip.findFirst({ where: { templateId: t.id, tripDate: d, status: { not: 'CANCELLED' } }, select: { id: true } });
          if (ex) {
            skipped++;
            continue;
          }
        }
        await db.trip.create({
          data: {
            companyId: ctx.companyId,
            tripNo: await nextTripNo(this.seq, ctx.companyId, d),
            tripDate: d,
            siteId: t.siteId,
            routeId: t.routeId,
            routeName: t.route.name,
            routeCode: t.route.code,
            templateId: t.id,
            assignedVehicleId: t.vehicleId,
            operatedVehicleId: t.vehicleId,
            assignedDriverId: t.driverId,
            operatedDriverId: t.driverId,
            scheduledStart: istAt(iso, t.startTime),
            scheduledEnd: istAt(iso, t.endTime),
            status: 'SCHEDULED',
            shiftCode: t.shiftCode,
            tripType: t.tripType,
            freezeKm: t.freezeKm,
            startingPoint: t.startingPoint,
            endingPoint: t.endingPoint,
          },
        });
        created++;
      }
    }
    return { created, skipped };
  }

  // ───── Daily planning ─────
  async planning(ctx: RequestCtx, q: { date: string; siteId?: string }) {
    const rows = await this.prisma.forTenant(ctx).trip.findMany({
      where: { tripDate: dateOnly(q.date)!, status: { not: 'CANCELLED' }, ...this.siteScope(ctx, q.siteId) },
      include: {
        site: { select: { name: true } },
        operatedVehicle: { select: { id: true, regNo: true } },
        operatedDriver: { select: { id: true, fullName: true, mobile: true } },
      },
      orderBy: [{ shiftCode: 'asc' }, { scheduledStart: 'asc' }],
    });
    return rows.map((t) => ({
      ...t,
      vehicleNo: t.operatedVehicle ? formatVehicleNo(t.operatedVehicle.regNo) : null,
      driverName: t.operatedDriver?.fullName ?? null,
      driverMobile: t.operatedDriver?.mobile ?? null,
      operated: t.status === 'ENDED' || t.status === 'STARTED',
    }));
  }

  // ───── Trip calendar (derived monthly grid per vehicle) ─────
  async calendar(ctx: RequestCtx, q: { month: string; siteId?: string }) {
    const days = monthDays(q.month);
    const db = this.prisma.forTenant(ctx);
    const from = dateOnly(days[0].date)!;
    const to = dateOnly(days[days.length - 1].date)!;
    const vehicles = await db.vehicle.findMany({
      where: { isActive: true, ...this.siteScope(ctx, q.siteId) },
      select: { id: true, regNo: true, vehicleType: true, site: { select: { name: true } } },
      orderBy: { regNo: 'asc' },
    });
    const ids = vehicles.map((v) => v.id);
    const [att, trips] = await Promise.all([
      db.attendance.findMany({ where: { kind: 'VEHICLE', vehicleId: { in: ids }, date: { gte: from, lte: to } }, select: { vehicleId: true, date: true, code: true } }),
      db.trip.findMany({
        where: { operatedVehicleId: { in: ids }, tripDate: { gte: from, lte: to }, status: { not: 'CANCELLED' } },
        select: { operatedVehicleId: true, tripDate: true, status: true, operatedDriverId: true, billingKm: true, odometerKm: true },
      }),
    ]);
    const attMap = new Map(att.map((a) => [`${a.vehicleId}|${a.date.toISOString().slice(0, 10)}`, a.code]));
    const tripMap = new Map<string, typeof trips>();
    for (const t of trips) {
      const k = `${t.operatedVehicleId}|${t.tripDate.toISOString().slice(0, 10)}`;
      tripMap.set(k, [...(tripMap.get(k) ?? []), t]);
    }
    const today = todayIST();
    const NON_OP = new Set(['MECHANIC_SHED', 'BREAKDOWN', 'HALT', 'OTHERS', 'BLOCKED', 'DOCUMENT_ISSUE', 'NOT_INSPECTED']);
    return {
      days,
      codes: TRIP_CALENDAR,
      rows: vehicles.map((v) => {
        const cells: Record<string, any> = {};
        let entered = 0;
        let ended = 0;
        let km = 0;
        for (const d of days) {
          const k = `${v.id}|${d.date}`;
          const a = attMap.get(k);
          const ts = tripMap.get(k) ?? [];
          entered += ts.length;
          const done = ts.filter((t) => t.status === 'ENDED');
          ended += done.length;
          const dayKm = done.reduce((s, t) => s + n(t.billingKm ?? t.odometerKm), 0);
          km += dayKm;
          let code: string | undefined;
          if (a && NON_OP.has(a)) code = a;
          else if (done.length) code = done.some((t) => !t.operatedDriverId) ? 'NO_DRIVER' : 'TRIPS_ENDED';
          else if (d.date <= today && (ts.length || a === 'OPERATED')) code = d.date < today ? 'NO_TRIPS' : undefined;
          else if (d.date < today) code = 'NO_ACTIVITY';
          if (code) cells[d.date] = { code, trips: ts.length, ended: done.length, km: Math.round(dayKm) };
        }
        return { id: v.id, name: formatVehicleNo(v.regNo), sub: [v.vehicleType, v.site?.name].filter(Boolean).join(' · '), cells, summary: { entered, ended, km: Math.round(km) } };
      }),
    };
  }

  // ───── Trip dashboard with previous-period comparison ─────
  async dashboard(ctx: RequestCtx, q: { from: string; to: string; siteId?: string; vehicleId?: string; driverId?: string }) {
    const db = this.prisma.forTenant(ctx);
    const span = Math.round((Date.parse(q.to) - Date.parse(q.from)) / 86400000) + 1;
    const prevTo = new Date(Date.parse(q.from) - 86400000);
    const prevFrom = new Date(prevTo.getTime() - (span - 1) * 86400000);
    const base = {
      status: { not: 'CANCELLED' as const },
      ...this.siteScope(ctx, q.siteId),
      ...(q.vehicleId ? { operatedVehicleId: q.vehicleId } : {}),
      ...(q.driverId ? { operatedDriverId: q.driverId } : {}),
    };
    const period = async (from: Date, to: Date) => {
      const where = { ...base, tripDate: { gte: from, lte: to } };
      const [total, ended, agg, vehOp, drvOp, noDriver] = await Promise.all([
        db.trip.count({ where }),
        db.trip.count({ where: { ...where, status: 'ENDED' } }),
        db.trip.aggregate({ where: { ...where, status: 'ENDED' }, _sum: { billingKm: true, odometerKm: true, gpsKm: true } }),
        db.trip.groupBy({ by: ['operatedVehicleId'], where: { ...where, status: 'ENDED', operatedVehicleId: { not: null } } }),
        db.trip.groupBy({ by: ['operatedDriverId'], where: { ...where, status: 'ENDED', operatedDriverId: { not: null } } }),
        db.trip.count({ where: { ...where, status: 'ENDED', operatedDriverId: null } }),
      ]);
      return { total, ended, km: n(agg._sum.billingKm), odoKm: n(agg._sum.odometerKm), gpsKm: n(agg._sum.gpsKm), vehiclesOperated: vehOp.length, operators: drvOp.length, tripsWithoutOperator: noDriver };
    };
    const fromD = dateOnly(q.from)!;
    const toD = dateOnly(q.to)!;
    const [cur, prev, fleet] = await Promise.all([period(fromD, toD), period(prevFrom, prevTo), db.vehicle.count({ where: { isActive: true, ...this.siteScope(ctx, q.siteId) } })]);

    const where = { ...base, tripDate: { gte: fromD, lte: toD } };
    const [bySiteDay, byDept, gpsDay, topVeh, recent] = await Promise.all([
      db.trip.groupBy({ by: ['tripDate', 'siteId'], where, _count: { _all: true } }),
      db.trip.groupBy({ by: ['department', 'siteId'], where, _count: { _all: true } }),
      db.trip.groupBy({ by: ['tripDate'], where: { ...where, status: 'ENDED' }, _sum: { odometerKm: true, gpsKm: true } }),
      db.trip.groupBy({ by: ['operatedVehicleId'], where: { ...where, status: 'ENDED', operatedVehicleId: { not: null } }, _count: { _all: true }, _sum: { billingKm: true, gpsKm: true }, orderBy: { _sum: { billingKm: 'desc' } }, take: 10 }),
      db.trip.findMany({
        where,
        orderBy: { scheduledStart: 'desc' },
        take: 10,
        include: { site: { select: { name: true } }, operatedVehicle: { select: { regNo: true } }, operatedDriver: { select: { fullName: true } } },
      }),
    ]);
    const siteIds = [...new Set([...bySiteDay.map((x) => x.siteId), ...byDept.map((x) => x.siteId)])];
    const sites = await db.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, name: true } });
    const siteName = new Map(sites.map((s) => [s.id, s.name]));
    const series: Record<string, any> = {};
    for (const g of bySiteDay) {
      const d = g.tripDate.toISOString().slice(0, 10);
      series[d] ??= { date: d };
      const nm = siteName.get(g.siteId) ?? 'Other';
      series[d][nm] = (series[d][nm] ?? 0) + g._count._all;
    }
    const vehs = await db.vehicle.findMany({ where: { id: { in: topVeh.map((t) => t.operatedVehicleId!) } }, select: { id: true, regNo: true } });
    const reg = new Map(vehs.map((v) => [v.id, formatVehicleNo(v.regNo)]));
    const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
    return {
      range: { from: q.from, to: q.to, prevFrom: prevFrom.toISOString().slice(0, 10), prevTo: prevTo.toISOString().slice(0, 10) },
      kpis: {
        totalTrips: { value: cur.total, prev: prev.total, delta: delta(cur.total, prev.total) },
        totalKm: { value: Math.round(cur.km), prev: Math.round(prev.km), delta: delta(cur.km, prev.km) },
        gpsKm: { value: Math.round(cur.gpsKm), prev: Math.round(prev.gpsKm), delta: delta(cur.gpsKm, prev.gpsKm) },
        operatedVehicles: { value: cur.vehiclesOperated, prev: prev.vehiclesOperated, delta: delta(cur.vehiclesOperated, prev.vehiclesOperated) },
        notOperatedVehicles: { value: Math.max(fleet - cur.vehiclesOperated, 0), prev: Math.max(fleet - prev.vehiclesOperated, 0), delta: null },
        operators: { value: cur.operators, prev: prev.operators, delta: delta(cur.operators, prev.operators) },
        noOperator: { value: cur.tripsWithoutOperator, prev: prev.tripsWithoutOperator, delta: null },
        completed: { value: cur.ended, prev: prev.ended, delta: delta(cur.ended, prev.ended), pct: pct(cur.ended, cur.total) },
      },
      siteSeries: Object.values(series).sort((a: any, b: any) => a.date.localeCompare(b.date)),
      siteNames: [...new Set(bySiteDay.map((g) => siteName.get(g.siteId) ?? 'Other'))],
      departments: byDept.map((g) => ({ site: siteName.get(g.siteId) ?? 'Other', department: g.department || 'General', trips: g._count._all })),
      gpsAccuracy: gpsDay
        .map((g) => ({ date: g.tripDate.toISOString().slice(0, 10), odometerKm: Math.round(n(g._sum.odometerKm)), gpsKm: Math.round(n(g._sum.gpsKm)), accuracy: pct(n(g._sum.gpsKm), n(g._sum.odometerKm)) }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      topVehicles: topVeh.map((t) => ({ vehicle: reg.get(t.operatedVehicleId!) ?? '', trips: t._count._all, km: Math.round(n(t._sum.billingKm)), gpsKm: Math.round(n(t._sum.gpsKm)) })),
      recent: recent.map((t) => ({
        id: t.id, tripNo: t.tripNo, tripDate: t.tripDate, site: t.site.name, route: t.routeName, tripType: t.tripType, status: t.status,
        vehicle: t.operatedVehicle ? formatVehicleNo(t.operatedVehicle.regNo) : null, driver: t.operatedDriver?.fullName ?? null, km: n(t.billingKm),
      })),
    };
  }
}

const OdoBody = z.object({ odometer: z.number().min(0).optional(), at: z.string().optional(), billingKm: z.number().min(0).optional(), tollsCrossed: z.number().int().min(0).optional() });

@Controller('trips')
class TripsController {
  constructor(private svc: TripsService) {}

  @Get('dashboard')
  @Can('trips.dashboard', 'view')
  dashboard(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), siteId: z.string().optional(), vehicleId: z.string().optional(), driverId: z.string().optional() }), q);
    return this.svc.dashboard(ctx, p);
  }

  @Get('planning')
  @Can('trips.planning', 'view')
  planning(@Ctx() ctx: RequestCtx, @Query() q: any) {
    return this.svc.planning(ctx, parseBody(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), siteId: z.string().optional() }), q));
  }

  @Get('calendar')
  @Can('trips.calendar', 'view')
  calendar(@Ctx() ctx: RequestCtx, @Query() q: any) {
    return this.svc.calendar(ctx, parseBody(z.object({ month: z.string(), siteId: z.string().optional() }), q));
  }

  @Post('schedule')
  @Can('trips.schedule', 'add')
  schedule(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(
      z.object({
        templateIds: z.array(z.string()).min(1, 'Select at least one template'),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Select at least one weekday'),
        skipExisting: z.boolean().default(true),
      }),
      body,
    );
    return this.svc.schedule(ctx, p);
  }

  @Patch(':id/assign')
  @Can('trips.planning', 'edit')
  assign(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.assign(ctx, id, parseBody(z.object({ operatedVehicleId: z.string().nullable().optional(), operatedDriverId: z.string().nullable().optional() }), body));
  }

  @Post(':id/start')
  @Can('trips', 'edit')
  start(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.start(ctx, id, parseBody(OdoBody, body));
  }

  @Post(':id/end')
  @Can('trips', 'edit')
  end(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.end(ctx, id, parseBody(OdoBody, body));
  }

  @Post(':id/not-operated')
  @Can('trips', 'edit')
  notOperated(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.notOperated(ctx, id, parseBody(z.object({ reason: z.string().optional() }), body).reason);
  }
}

@Module({ controllers: [TripsController], providers: [TripHooks, TripsService], exports: [TripsService] })
export class TripsModule {}
