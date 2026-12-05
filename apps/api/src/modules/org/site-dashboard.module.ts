import { BadRequestException, Controller, Get, Module, Query } from '@nestjs/common';
import { formatVehicleNo } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly, istDayEnd, istDayStart } from '../../common/serialize';
import { parseBody } from '../../common/validation';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const NON_OP = ['MECHANIC_SHED', 'BREAKDOWN', 'HALT', 'OTHERS', 'BLOCKED', 'DOCUMENT_ISSUE', 'NOT_INSPECTED'];

@Controller('sites')
class SiteDashboardController {
  constructor(private prisma: PrismaService) {}

  /** Site Dashboard: tiles with previous-period comparison + per-vehicle table */
  @Get('dashboard')
  @Can('sites.dashboard', 'view')
  async dashboard(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(z.object({ siteId: z.string(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), q);
    if (!ctx.allSites && !ctx.siteIds.includes(p.siteId)) throw new BadRequestException('Site outside your scope');
    const db = this.prisma.forTenant(ctx);
    const site = await db.site.findFirst({ where: { id: p.siteId }, include: { zone: { select: { name: true } } } });
    if (!site) throw new BadRequestException('Site not found');
    const span = Math.round((Date.parse(p.to) - Date.parse(p.from)) / 86400000) + 1;
    const prevTo = new Date(Date.parse(p.from) - 86400000).toISOString().slice(0, 10);
    const prevFrom = new Date(Date.parse(prevTo) - (span - 1) * 86400000).toISOString().slice(0, 10);

    const period = async (from: string, to: string) => {
      const tw = { siteId: p.siteId, status: 'ENDED' as const, tripDate: { gte: dateOnly(from)!, lte: dateOnly(to)! } };
      const [trips, fuel, vehOp] = await Promise.all([
        db.trip.aggregate({ where: tw, _count: { _all: true }, _sum: { billingKm: true, odometerKm: true } }),
        db.fuelEntry.aggregate({ where: { siteId: p.siteId, entryDate: { gte: istDayStart(from), lte: istDayEnd(to) } }, _sum: { qty: true, cost: true } }),
        db.trip.groupBy({ by: ['operatedVehicleId'], where: { ...tw, operatedVehicleId: { not: null } } }),
      ]);
      const km = n(trips._sum.odometerKm) || n(trips._sum.billingKm);
      const qty = n(fuel._sum.qty);
      return { trips: trips._count._all, km: Math.round(km), fuelQty: Math.round(qty), fuelCost: Math.round(n(fuel._sum.cost)), mileage: qty ? Math.round((km / qty) * 100) / 100 : 0, vehiclesOperated: vehOp.length };
    };
    const [cur, prev, vehicles, drivers] = await Promise.all([
      period(p.from, p.to),
      period(prevFrom, prevTo),
      db.vehicle.findMany({ where: { siteId: p.siteId }, select: { id: true, regNo: true, vehicleType: true, brand: true, model: true, manufacturedYear: true, isActive: true }, orderBy: { regNo: 'asc' } }),
      db.driver.count({ where: { siteId: p.siteId, isActive: true } }),
    ]);

    const ids = vehicles.map((v) => v.id);
    const range = { gte: dateOnly(p.from)!, lte: dateOnly(p.to)! };
    const [tripRows, att] = await Promise.all([
      db.trip.findMany({ where: { operatedVehicleId: { in: ids }, status: 'ENDED', tripDate: range }, select: { operatedVehicleId: true, tripDate: true, billingKm: true, odometerKm: true } }),
      db.attendance.findMany({ where: { kind: 'VEHICLE', vehicleId: { in: ids }, date: range }, select: { vehicleId: true, date: true, code: true } }),
    ]);
    const rows = vehicles.map((v) => {
      const t = tripRows.filter((x) => x.operatedVehicleId === v.id);
      const opDays = new Set(t.map((x) => x.tripDate.toISOString().slice(0, 10)));
      att.filter((a) => a.vehicleId === v.id && a.code === 'OPERATED').forEach((a) => opDays.add(a.date.toISOString().slice(0, 10)));
      const nonOp = att.filter((a) => a.vehicleId === v.id && NON_OP.includes(a.code) && !opDays.has(a.date.toISOString().slice(0, 10))).length;
      return {
        id: v.id, registration: formatVehicleNo(v.regNo), type: v.vehicleType, brand: v.brand, model: v.model, mfgYear: v.manufacturedYear,
        operatedDays: opDays.size, nonOperatedDays: nonOp, trips: t.length, km: Math.round(t.reduce((s, x) => s + n(x.odometerKm ?? x.billingKm), 0)), status: v.isActive ? 'Active' : 'Inactive',
      };
    });
    const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
    const tile = (k: keyof typeof cur) => ({ value: cur[k], prev: prev[k], delta: delta(cur[k], prev[k]) });
    return {
      site: { id: site.id, name: site.name, code: site.code, zone: site.zone?.name, lat: site.lat, lng: site.lng },
      range: { from: p.from, to: p.to, prevFrom, prevTo },
      tiles: {
        vehicles: { value: vehicles.filter((v) => v.isActive).length },
        drivers: { value: drivers },
        vehiclesOperated: tile('vehiclesOperated'),
        trips: tile('trips'),
        km: tile('km'),
        fuelQty: tile('fuelQty'),
        fuelCost: tile('fuelCost'),
        mileage: tile('mileage'),
      },
      vehicles: rows,
    };
  }
}

@Module({ controllers: [SiteDashboardController] })
export class SiteDashboardModule {}
