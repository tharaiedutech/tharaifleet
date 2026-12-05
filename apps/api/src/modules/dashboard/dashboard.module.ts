import { BadRequestException, Controller, Get, Injectable, Module, Query, Res } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatVehicleNo, todayIST } from '@tharai/shared';
import type { Response } from 'express';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { ExcelService } from '../../common/excel/excel.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly, istDayEnd, istDayStart } from '../../common/serialize';

const n = (v: unknown) => Number(v ?? 0);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  private range(from?: string, to?: string) {
    const t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : todayIST();
    const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : t;
    if (f > t) throw new BadRequestException('"from" must be on or before "to"');
    return { from: f, to: t, fromD: dateOnly(f)!, toD: dateOnly(t)!, fromTs: istDayStart(f), toTs: istDayEnd(t) };
  }

  /** site restriction as Prisma where fragment + raw SQL fragment */
  private scope(ctx: RequestCtx, field = 'siteId') {
    if (ctx.allSites) return { where: {}, sql: Prisma.empty };
    return {
      where: { [field]: { in: ctx.siteIds } },
      sql: ctx.siteIds.length ? Prisma.sql`AND t."siteId" IN (${Prisma.join(ctx.siteIds)})` : Prisma.sql`AND false`,
    };
  }

  async overview(ctx: RequestCtx, fromQ?: string, toQ?: string) {
    const r = this.range(fromQ, toQ);
    const db = this.prisma.forTenant(ctx);
    const sc = this.scope(ctx);
    const tripWhere = { tripDate: { gte: r.fromD, lte: r.toD }, ...sc.where };
    const soon = dateOnly(todayIST())!;
    soon.setUTCDate(soon.getUTCDate() + 30);
    const today = dateOnly(todayIST())!;
    const snapDay = r.to < todayIST() ? r.toD : today;

    const [
      vehiclesTotal, driversTotal, sitesTotal,
      tripsTotal, tripsEnded, operatedVeh, operatedVehAtt, deployedDrivers, deployedSites,
      fuelAgg, expenseAgg, maintAgg, tyreAgg, emiAgg, emiPaidAgg,
    ] = await Promise.all([
      db.vehicle.count({ where: { isActive: true, ...sc.where } }),
      db.driver.count({ where: { isActive: true, ...sc.where } }),
      db.site.count({ where: { isActive: true, ...(ctx.allSites ? {} : { id: { in: ctx.siteIds } }) } }),
      db.trip.count({ where: { ...tripWhere, status: { not: 'CANCELLED' } } }),
      db.trip.count({ where: { ...tripWhere, status: 'ENDED' } }),
      db.trip.groupBy({ by: ['operatedVehicleId'], where: { ...tripWhere, status: 'ENDED', operatedVehicleId: { not: null } } }),
      db.attendance.groupBy({ by: ['vehicleId'], where: { kind: 'VEHICLE', code: 'OPERATED', date: { gte: r.fromD, lte: r.toD }, vehicle: { isActive: true, ...sc.where } } }),
      db.trip.groupBy({ by: ['operatedDriverId'], where: { ...tripWhere, status: 'ENDED', operatedDriverId: { not: null } } }),
      db.trip.groupBy({ by: ['siteId'], where: { ...tripWhere, status: 'ENDED' } }),
      db.fuelEntry.aggregate({ where: { entryDate: { gte: r.fromTs, lte: r.toTs }, ...sc.where }, _sum: { cost: true, paidAmount: true } }),
      db.expense.aggregate({ where: { expenseDate: { gte: r.fromD, lte: r.toD }, ...sc.where }, _sum: { amount: true, paidAmount: true } }),
      db.maintenanceBill.aggregate({ where: { entryDate: { gte: r.fromD, lte: r.toD }, ...(ctx.allSites ? {} : { vehicle: sc.where }) }, _sum: { total: true, paidAmount: true } }),
      db.tyre.aggregate({ where: { purchaseDate: { gte: r.fromD, lte: r.toD } }, _sum: { price: true, paidAmount: true } }),
      this.prisma.emiSchedule.aggregate({ where: { loan: { companyId: ctx.companyId, deletedAt: null }, dueDate: { gte: r.fromD, lte: r.toD } }, _sum: { emiAmount: true } }),
      this.prisma.emiSchedule.aggregate({ where: { loan: { companyId: ctx.companyId, deletedAt: null }, dueDate: { gte: r.fromD, lte: r.toD }, status: 'PAID' }, _sum: { emiAmount: true } }),
    ]);

    const opVeh = new Set([...operatedVeh.map((x) => x.operatedVehicleId), ...operatedVehAtt.map((x) => x.vehicleId)].filter(Boolean));
    const util = (total: number, op: number) => ({ total, operated: Math.min(op, total), nonOperated: Math.max(total - op, 0), pct: pct(Math.min(op, total), total) });

    const fuel = { total: n(fuelAgg._sum.cost), paid: n(fuelAgg._sum.paidAmount) };
    const other = { total: n(expenseAgg._sum.amount) + n(maintAgg._sum.total), paid: n(expenseAgg._sum.paidAmount) + n(maintAgg._sum.paidAmount) };
    const tyre = { total: n(tyreAgg._sum.price), paid: n(tyreAgg._sum.paidAmount) };
    const loan = { total: n(emiAgg._sum.emiAmount), paid: n(emiPaidAgg._sum.emiAmount) };
    const withUnpaid = (x: { total: number; paid: number }) => ({ ...x, notPaid: Math.max(x.total - x.paid, 0) });
    const overall = { total: fuel.total + other.total + tyre.total + loan.total, paid: fuel.paid + other.paid + tyre.paid + loan.paid };

    return {
      range: { from: r.from, to: r.to },
      utilization: {
        vehicle: util(vehiclesTotal, opVeh.size),
        trip: { total: tripsTotal, operated: tripsEnded, nonOperated: tripsTotal - tripsEnded, pct: pct(tripsEnded, tripsTotal) },
        driver: util(driversTotal, deployedDrivers.length),
        site: util(sitesTotal, deployedSites.length),
      },
      expenses: { overall: withUnpaid(overall), fuel: withUnpaid(fuel), loan: withUnpaid(loan), tyre: withUnpaid(tyre) },
      attendance: await this.attendanceSnapshot(ctx, snapDay),
      performance: await this.performance(ctx, r),
      alerts: await this.alerts(ctx, today, soon),
      tripTrend: await this.tripTrend(ctx, r.to),
      expenseBreakdown: await this.expenseBreakdown(ctx, r, fuel.total, n(maintAgg._sum.total), tyre.total, loan.total),
      top: await this.top(ctx, r),
    };
  }

  private async attendanceSnapshot(ctx: RequestCtx, day: Date) {
    const db = this.prisma.forTenant(ctx);
    const sc = this.scope(ctx);
    const kinds = [
      { key: 'employee', kind: 'EMPLOYEE' as const, total: db.employee.count({ where: { isActive: true } }) },
      { key: 'supervisor', kind: 'SUPERVISOR' as const, total: db.supervisor.count({ where: { isActive: true, ...(ctx.allSites ? {} : { sites: { some: { siteId: { in: ctx.siteIds } } } }) } }) },
      { key: 'driver', kind: 'DRIVER' as const, total: db.driver.count({ where: { isActive: true, ...sc.where } }) },
    ];
    const out: Record<string, any> = { date: day.toISOString().slice(0, 10) };
    for (const k of kinds) {
      const total = await k.total;
      const rows = await db.attendance.groupBy({ by: ['code'], where: { kind: k.kind, date: day }, _count: { _all: true } });
      const c = Object.fromEntries(rows.map((x) => [x.code, x._count._all]));
      const present = (c.P ?? 0) + (c.HD ?? 0);
      const absent = c.A ?? 0;
      out[k.key] = { total, present, absent, pct: pct(present, total) };
    }
    return out;
  }

  private async performance(ctx: RequestCtx, r: ReturnType<DashboardService['range']>) {
    const db = this.prisma.forTenant(ctx);
    const sc = this.scope(ctx);
    // Site: share of sites whose trip completion ≥ 95%
    const siteTrips = await db.trip.groupBy({ by: ['siteId', 'status'], where: { tripDate: { gte: r.fromD, lte: r.toD }, scheduledStart: { lte: new Date() }, status: { not: 'CANCELLED' }, ...sc.where }, _count: { _all: true } });
    const perSite = new Map<string, { t: number; e: number }>();
    for (const g of siteTrips) {
      const s = perSite.get(g.siteId) ?? { t: 0, e: 0 };
      s.t += g._count._all;
      if (g.status === 'ENDED') s.e += g._count._all;
      perSite.set(g.siteId, s);
    }
    const goodSites = [...perSite.values()].filter((s) => s.t && s.e / s.t >= 0.95).length;
    // Vehicle: active vehicles with no breakdown / mechanic-shed day in range
    const totalVeh = await db.vehicle.count({ where: { isActive: true, ...sc.where } });
    const badVeh = await db.attendance.groupBy({ by: ['vehicleId'], where: { kind: 'VEHICLE', code: { in: ['BREAKDOWN', 'MECHANIC_SHED'] }, date: { gte: r.fromD, lte: r.toD }, vehicle: { isActive: true, ...sc.where } } });
    // Driver: active drivers with zero absences in range
    const totalDrv = await db.driver.count({ where: { isActive: true, ...sc.where } });
    const absentDrv = await db.attendance.groupBy({ by: ['driverId'], where: { kind: 'DRIVER', code: 'A', date: { gte: r.fromD, lte: r.toD }, driver: { isActive: true, ...sc.where } } });
    return {
      site: { good: goodSites, total: perSite.size, pct: pct(goodSites, perSite.size), rule: 'Sites with ≥95% of due trips completed' },
      vehicle: { good: totalVeh - badVeh.length, total: totalVeh, pct: pct(totalVeh - badVeh.length, totalVeh), rule: 'Vehicles with no breakdown / shed days' },
      driver: { good: totalDrv - absentDrv.length, total: totalDrv, pct: pct(totalDrv - absentDrv.length, totalDrv), rule: 'Drivers with no absences' },
    };
  }

  private async alerts(ctx: RequestCtx, today: Date, soon: Date) {
    const db = this.prisma.forTenant(ctx);
    const sc = this.scope(ctx);
    const vehDocs = ['roadTaxExpiry', 'permitExpiry', 'insuranceExpiry', 'fitnessExpiry', 'pollutionExpiry', 'nationalPermitExpiry'];
    const drvDocs = ['licenseTrExpiry', 'badgeExpiry', 'pvcExpiry', 'bgvExpiry', 'medicalExpiry'];
    const anyLte = (fields: string[], d: Date) => ({ OR: fields.map((f) => ({ [f]: { not: null, lte: d } })) });
    const anyLt = (fields: string[], d: Date) => ({ OR: fields.map((f) => ({ [f]: { not: null, lt: d } })) });
    const week = new Date(today);
    week.setUTCDate(week.getUTCDate() + 7);
    const staleGps = new Date(Date.now() - 30 * 60000);

    const [vT, vC, dT, dC, pmT, pmC, tyT, tyC, emiT, emiC, advT, gpsT, gpsC, tkT, tkC] = await Promise.all([
      db.vehicle.count({ where: { isActive: true, ...sc.where, ...anyLte(vehDocs, soon) } }),
      db.vehicle.count({ where: { isActive: true, ...sc.where, ...anyLt(vehDocs, today) } }),
      db.driver.count({ where: { isActive: true, ...sc.where, ...anyLte(drvDocs, soon) } }),
      db.driver.count({ where: { isActive: true, ...sc.where, ...anyLt(drvDocs, today) } }),
      db.pmRule.count({ where: { isActive: true, status: { in: ['DUE_SOON', 'OVERDUE'] } } }),
      db.pmRule.count({ where: { isActive: true, status: 'OVERDUE' } }),
      db.tyreInspection.count({ where: { inspectDate: { gte: new Date(today.getTime() - 30 * 86400000) }, condition: { in: ['POOR', 'CRITICAL'] } } }),
      db.tyreInspection.count({ where: { inspectDate: { gte: new Date(today.getTime() - 30 * 86400000) }, condition: 'CRITICAL' } }),
      this.prisma.emiSchedule.count({ where: { loan: { companyId: ctx.companyId, deletedAt: null, loanFor: 'VEHICLE' }, status: { not: 'PAID' }, dueDate: { lte: week } } }),
      this.prisma.emiSchedule.count({ where: { loan: { companyId: ctx.companyId, deletedAt: null, loanFor: 'VEHICLE' }, status: { not: 'PAID' }, dueDate: { lt: today } } }),
      db.employeeAdvance.count({ where: { status: 'ACTIVE' } }),
      db.gpsDevice.count({ where: { isActive: true, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleGps } }, { planEnd: { lte: soon } }] } }),
      db.gpsDevice.count({ where: { isActive: true, planEnd: { lt: today } } }),
      db.ticket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      db.ticket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, priority: { in: ['HIGH', 'CRITICAL'] } } }),
    ]);
    const tiles = [
      { key: 'vehicleDocs', label: 'Vehicle Docs Expiry', total: vT, critical: vC, link: '/vehicles' },
      { key: 'driverDocs', label: 'Driver Docs Expiry', total: dT, critical: dC, link: '/drivers' },
      { key: 'maintenance', label: 'Maintenance', total: pmT, critical: pmC, link: '/maintenance/pm' },
      { key: 'tyre', label: 'Tyre', total: tyT, critical: tyC, link: '/tyres/status' },
      { key: 'emiVehicle', label: 'EMI – Vehicle', total: emiT, critical: emiC, link: '/loans' },
      { key: 'emiEmployee', label: 'EMI – Employee', total: advT, critical: 0, link: '/loans/advances' },
      { key: 'gps', label: 'GPS', total: gpsT, critical: gpsC, link: '/gps' },
      { key: 'tickets', label: 'Tickets', total: tkT, critical: tkC, link: '/tickets' },
    ];
    return { total: tiles.reduce((a, t) => a + t.total, 0), critical: tiles.reduce((a, t) => a + t.critical, 0), tiles };
  }

  private async tripTrend(ctx: RequestCtx, to: string) {
    const end = dateOnly(to)!;
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 6);
    const rows = await this.prisma.forTenant(ctx).trip.groupBy({
      by: ['tripDate', 'status'],
      where: { tripDate: { gte: start, lte: end }, status: { not: 'CANCELLED' }, ...this.scope(ctx).where },
      _count: { _all: true },
    });
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });
    return days.map((d) => {
      const day = rows.filter((x) => x.tripDate.toISOString().slice(0, 10) === d);
      return {
        date: d,
        total: day.reduce((a, x) => a + x._count._all, 0),
        completed: day.filter((x) => x.status === 'ENDED').reduce((a, x) => a + x._count._all, 0),
      };
    });
  }

  private async expenseBreakdown(ctx: RequestCtx, r: ReturnType<DashboardService['range']>, fuel: number, maint: number, tyre: number, emi: number) {
    const byCat = await this.prisma.forTenant(ctx).expense.groupBy({
      by: ['categoryId'],
      where: { expenseDate: { gte: r.fromD, lte: r.toD }, ...this.scope(ctx).where },
      _sum: { amount: true },
    });
    const cats = await this.prisma.forTenant(ctx).expenseCategory.findMany({ where: { id: { in: byCat.map((c) => c.categoryId) } } });
    const name = new Map(cats.map((c) => [c.id, c.name]));
    return [
      { name: 'Fuel', value: fuel },
      { name: 'Maintenance', value: maint },
      { name: 'Tyres', value: tyre },
      { name: 'Loan EMI', value: emi },
      ...byCat.map((c) => ({ name: name.get(c.categoryId) ?? 'Other', value: n(c._sum.amount) })),
    ].filter((x) => x.value > 0);
  }

  private async top(ctx: RequestCtx, r: ReturnType<DashboardService['range']>) {
    const sc = this.scope(ctx).sql;
    const where = Prisma.sql`WHERE t."companyId" = ${ctx.companyId} AND t."deletedAt" IS NULL AND t."status" = 'ENDED'
      AND t."tripDate" BETWEEN ${r.fromD} AND ${r.toD} ${sc}`;
    const km = Prisma.sql`COALESCE(SUM(COALESCE(t."odometerKm", t."billingKm", 0)), 0)::float`;
    const [sites, drivers, vehicles] = await Promise.all([
      this.prisma.$queryRaw<any[]>`SELECT s."name" AS name, COUNT(*)::int AS trips, ${km} AS km
        FROM "Trip" t JOIN "Site" s ON s.id = t."siteId" ${where} GROUP BY s."name" ORDER BY km DESC LIMIT 5`,
      this.prisma.$queryRaw<any[]>`SELECT d."fullName" AS name, COUNT(*)::int AS trips, ${km} AS km
        FROM "Trip" t JOIN "Driver" d ON d.id = t."operatedDriverId" ${where} GROUP BY d."fullName" ORDER BY km DESC LIMIT 5`,
      this.prisma.$queryRaw<any[]>`SELECT v."regNo" AS name, COUNT(*)::int AS trips, ${km} AS km
        FROM "Trip" t JOIN "Vehicle" v ON v.id = t."operatedVehicleId" ${where} GROUP BY v."regNo" ORDER BY km DESC LIMIT 5`,
    ]);
    return { sites, drivers, vehicles: vehicles.map((v) => ({ ...v, name: formatVehicleNo(v.name) })) };
  }

  /** Excel for a utilisation tile: one row per vehicle/driver/site/trip with operated flag */
  async tileRows(ctx: RequestCtx, tile: string, fromQ?: string, toQ?: string) {
    const r = this.range(fromQ, toQ);
    const db = this.prisma.forTenant(ctx);
    const sc = this.scope(ctx);
    const tripWhere = { tripDate: { gte: r.fromD, lte: r.toD }, ...sc.where };
    if (tile === 'trip') {
      const trips = await db.trip.findMany({
        where: { ...tripWhere, status: { not: 'CANCELLED' } },
        include: { site: { select: { name: true } }, operatedVehicle: { select: { regNo: true } }, operatedDriver: { select: { fullName: true } } },
        orderBy: [{ tripDate: 'asc' }, { scheduledStart: 'asc' }],
      });
      return {
        title: 'Trip Completion',
        columns: [
          { key: 'tripNo', label: 'Trip No' }, { key: 'tripDate', label: 'Date', type: 'date' as const }, { key: 'site', label: 'Site' },
          { key: 'route', label: 'Route' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'driver', label: 'Driver' }, { key: 'status', label: 'Status' },
        ],
        rows: trips.map((t) => ({ tripNo: t.tripNo, tripDate: t.tripDate, site: t.site.name, route: t.routeName, vehicle: formatVehicleNo(t.operatedVehicle?.regNo), driver: t.operatedDriver?.fullName, status: t.status })),
      };
    }
    const ended = await db.trip.findMany({ where: { ...tripWhere, status: 'ENDED' }, select: { operatedVehicleId: true, operatedDriverId: true, siteId: true } });
    const cols = [{ key: 'name', label: 'Name' }, { key: 'sub', label: 'Details' }, { key: 'trips', label: 'Trips', type: 'number' as const }, { key: 'state', label: 'Status' }];
    const countBy = (k: 'operatedVehicleId' | 'operatedDriverId' | 'siteId') => ended.reduce((m, t) => (t[k] ? m.set(t[k]!, (m.get(t[k]!) ?? 0) + 1) : m), new Map<string, number>());
    const mk = (id: string, name: string, sub: string, m: Map<string, number>) => ({ name, sub, trips: m.get(id) ?? 0, state: m.get(id) ? 'Operated' : 'Non-Operated' });
    if (tile === 'vehicle') {
      const m = countBy('operatedVehicleId');
      const vs = await db.vehicle.findMany({ where: { isActive: true, ...sc.where }, select: { id: true, regNo: true, vehicleType: true }, orderBy: { regNo: 'asc' } });
      return { title: 'Vehicle Utilization', columns: cols, rows: vs.map((v) => mk(v.id, formatVehicleNo(v.regNo), v.vehicleType, m)) };
    }
    if (tile === 'driver') {
      const m = countBy('operatedDriverId');
      const ds = await db.driver.findMany({ where: { isActive: true, ...sc.where }, select: { id: true, fullName: true, driverCode: true }, orderBy: { fullName: 'asc' } });
      return { title: 'Driver Deployment', columns: cols, rows: ds.map((d) => mk(d.id, d.fullName, d.driverCode, m)) };
    }
    if (tile === 'site') {
      const m = countBy('siteId');
      const ss = await db.site.findMany({ where: { isActive: true, ...(ctx.allSites ? {} : { id: { in: ctx.siteIds } }) }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } });
      return { title: 'Site Deployment', columns: cols, rows: ss.map((s) => mk(s.id, s.name, s.code, m)) };
    }
    throw new BadRequestException('Unknown tile');
  }
}

@Controller('dashboard')
class DashboardController {
  constructor(
    private svc: DashboardService,
    private excel: ExcelService,
  ) {}

  @Get()
  @Can('dashboard', 'view')
  overview(@Ctx() ctx: RequestCtx, @Query('from') from?: string, @Query('to') to?: string) {
    return this.svc.overview(ctx, from, to);
  }

  @Get('export')
  @Can('dashboard', 'export')
  async export(@Ctx() ctx: RequestCtx, @Query('tile') tile: string, @Query('from') from: string, @Query('to') to: string, @Res() res: Response) {
    const { title, columns, rows } = await this.svc.tileRows(ctx, tile, from, to);
    const buf = await this.excel.toWorkbook(title, columns, rows);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${tile}-utilization.xlsx"`);
    res.send(buf);
  }
}

@Module({ controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
