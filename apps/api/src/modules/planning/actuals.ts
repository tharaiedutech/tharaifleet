/** Actual revenue / cost per vehicle over a date range — shared by Budget sync, Budget comparison and Zone analytics. */
import type { PrismaClient } from '@prisma/client';
import { contractIncome } from '../reports/reports.module';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const d0 = (s: string) => new Date(s + 'T00:00:00.000Z');
const istStart = (s: string) => new Date(s + 'T00:00:00.000+05:30');
const istEnd = (s: string) => new Date(s + 'T23:59:59.999+05:30');

export interface VehicleActuals {
  km: number;
  odoKm: number;
  trips: number;
  revenue: number;
  fuel: number;
  maintenance: number;
  tyre: number;
  battery: number;
  other: number;
  emi: number;
  salary: number;
  cost: number;
  profit: number;
}

export async function vehicleActuals(prisma: PrismaClient, companyId: string, vehicleIds: string[], from: string, to: string): Promise<Map<string, VehicleActuals>> {
  const dr = { gte: d0(from), lte: d0(to) };
  const tr = { gte: istStart(from), lte: istEnd(to) };
  const days = Math.round((d0(to).getTime() - d0(from).getTime()) / 86400000) + 1;
  const base = { companyId, deletedAt: null };
  const [trips, fuel, bills, exps, tyres, rets, bats, emis, cvs, drivers] = await Promise.all([
    prisma.trip.groupBy({ by: ['operatedVehicleId'], where: { ...base, operatedVehicleId: { in: vehicleIds }, status: 'ENDED', tripDate: dr }, _count: { _all: true }, _sum: { billingKm: true, odometerKm: true } }),
    prisma.fuelEntry.groupBy({ by: ['vehicleId'], where: { ...base, vehicleId: { in: vehicleIds }, entryDate: tr }, _sum: { cost: true } }),
    prisma.maintenanceBill.groupBy({ by: ['vehicleId'], where: { ...base, vehicleId: { in: vehicleIds }, entryDate: dr }, _sum: { total: true } }),
    prisma.expense.groupBy({ by: ['vehicleId'], where: { ...base, vehicleId: { in: vehicleIds }, expenseDate: dr }, _sum: { amount: true } }),
    prisma.tyreAllocation.findMany({ where: { ...base, vehicleId: { in: vehicleIds }, allotDate: dr, notes: { not: 'Rotation' } }, select: { vehicleId: true, tyre: { select: { price: true } } } }),
    prisma.tyreRetread.groupBy({ by: ['vehicleId'], where: { ...base, vehicleId: { in: vehicleIds }, sentDate: dr }, _sum: { cost: true } }),
    prisma.battery.groupBy({ by: ['vehicleId'], where: { ...base, vehicleId: { in: vehicleIds }, purchaseDate: dr }, _sum: { total: true } }),
    prisma.emiSchedule.findMany({ where: { dueDate: dr, loan: { ...base, vehicleId: { in: vehicleIds } } }, select: { emiAmount: true, loan: { select: { vehicleId: true } } } }),
    prisma.contractVehicle.findMany({ where: { vehicleId: { in: vehicleIds }, contract: { ...base, status: 'ACTIVE' } }, include: { contract: { include: { vehicles: { select: { id: true } } } } } }),
    // crew cost: monthly salary of the driver who drove the vehicle most, pro-rated
    prisma.trip.groupBy({ by: ['operatedVehicleId', 'operatedDriverId'], where: { ...base, operatedVehicleId: { in: vehicleIds }, status: 'ENDED', tripDate: dr, operatedDriverId: { not: null } }, _count: { _all: true } }),
  ]);
  const drvIds = [...new Set(drivers.map((d) => d.operatedDriverId!))];
  const salaries = new Map((await prisma.driver.findMany({ where: { id: { in: drvIds } }, select: { id: true, salary: true } })).map((d) => [d.id, n(d.salary)]));
  const out = new Map<string, VehicleActuals>();
  for (const id of vehicleIds) {
    const t = trips.find((x) => x.operatedVehicleId === id);
    const g = (rows: any[], k: string, f: string) => n(rows.find((x) => x[k] === id)?._sum?.[f]);
    const km = n(t?._sum.billingKm);
    const inc = contractIncome(cvs.find((c) => c.vehicleId === id) as any, days, km);
    const main = drivers.filter((d) => d.operatedVehicleId === id).sort((a, b) => b._count._all - a._count._all)[0];
    const a: VehicleActuals = {
      km: Math.round(km),
      odoKm: Math.round(n(t?._sum.odometerKm)),
      trips: t?._count._all ?? 0,
      revenue: r2(inc.rent + inc.extra),
      fuel: r2(g(fuel, 'vehicleId', 'cost')),
      maintenance: r2(g(bills, 'vehicleId', 'total')),
      tyre: r2(tyres.filter((x) => x.vehicleId === id).reduce((s, x) => s + n(x.tyre.price), 0) + g(rets, 'vehicleId', 'cost')),
      battery: r2(g(bats, 'vehicleId', 'total')),
      other: r2(g(exps, 'vehicleId', 'amount')),
      emi: r2(emis.filter((e) => e.loan.vehicleId === id).reduce((s, e) => s + n(e.emiAmount), 0)),
      salary: r2(main ? ((salaries.get(main.operatedDriverId!) ?? 0) * days) / 30.44 : 0),
      cost: 0,
      profit: 0,
    };
    a.cost = r2(a.fuel + a.maintenance + a.tyre + a.battery + a.other + a.emi + a.salary);
    a.profit = r2(a.revenue - a.cost);
    out.set(id, a);
  }
  return out;
}

export function rag(marginPct: number | null, targetPct: number | null): 'GREEN' | 'AMBER' | 'RED' {
  if (marginPct === null) return 'AMBER';
  if (marginPct < 0) return 'RED';
  return marginPct >= (targetPct ?? 10) ? 'GREEN' : 'AMBER';
}
