import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Query, Res } from '@nestjs/common';
import { CUSTOM_REPORT_MODULES, formatDate, formatDateTime, formatVehicleNo, RESOURCES, todayIST } from '@tharai/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { can, type RequestCtx } from '../../common/auth/request-ctx';
import { Can, Ctx } from '../../common/auth/decorators';
import { ResourceService } from '../../common/crud/resource.service';
import { ExcelService, type ExportColumn } from '../../common/excel/excel.service';
import { PdfService } from '../../common/pdf/pdf.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly, istDayEnd, istDayStart } from '../../common/serialize';
import { parseBody } from '../../common/validation';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const veh = (v?: { regNo: string } | null) => (v ? formatVehicleNo(v.regNo) : '');

type Col = ExportColumn;
interface Report {
  title: string;
  columns: Col[];
  rows: any[];
  totals?: Record<string, number>;
}
interface Range {
  from: string;
  to: string;
  siteId?: string;
}

export const REPORT_LIST = [
  { key: 'pnl', title: 'Profit & Loss (per vehicle)' },
  { key: 'fuel', title: 'Fuel Report' },
  { key: 'tripsheet', title: 'Tripsheet Report' },
  { key: 'mechanical', title: 'Mechanical Expenses' },
  { key: 'rto', title: 'RTO Expenses' },
  { key: 'others', title: 'Other Expenses' },
  { key: 'battery-tyre', title: 'Battery & Tyre Expenses' },
  { key: 'supervisor-attendance', title: 'Supervisor Attendance' },
  { key: 'tyre-purchase', title: 'Tyre Purchase' },
  { key: 'battery-purchase', title: 'Battery Purchase' },
  { key: 'driver', title: 'Driver Report' },
  { key: 'site', title: 'Site Report' },
];

/** Contract income for a vehicle over a range: pro-rated rent + extra KM above the pro-rated limit */
export function contractIncome(cv: { monthlyRent: any; contract: { baseMonthlyRent: any; kmLimit: any; extraKmRate: any; vehicles: unknown[] } } | undefined, days: number, billingKm: number) {
  if (!cv) return { rent: 0, extra: 0 };
  const share = Math.max(cv.contract.vehicles.length, 1);
  const monthly = cv.monthlyRent !== null ? n(cv.monthlyRent) : n(cv.contract.baseMonthlyRent) / share;
  const factor = days / 30.44;
  const limit = (n(cv.contract.kmLimit) / share) * factor;
  return { rent: r2(monthly * factor), extra: r2(Math.max(billingKm - limit, 0) * n(cv.contract.extraKmRate)) };
}

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  private scope(ctx: RequestCtx, siteId?: string, field = 'siteId') {
    if (siteId) return { [field]: siteId };
    return ctx.allSites ? {} : { [field]: { in: ctx.siteIds } };
  }

  async build(ctx: RequestCtx, key: string, r: Range): Promise<Report> {
    const db = this.prisma.forTenant(ctx);
    const dr = { gte: dateOnly(r.from)!, lte: dateOnly(r.to)! };
    const tr = { gte: istDayStart(r.from), lte: istDayEnd(r.to) };
    const days = Math.round((dr.lte.getTime() - dr.gte.getTime()) / 86400000) + 1;
    const vScope = this.scope(ctx, r.siteId);
    const expRows = async (groups: string[] | null) =>
      db.expense.findMany({
        where: { expenseDate: dr, ...vScope, category: groups === null ? { OR: [{ reportGroup: null }, { reportGroup: { in: ['OTHERS', 'DRIVER'] } }] } : { reportGroup: { in: groups } } },
        include: { category: { select: { name: true } }, vehicle: { select: { regNo: true } }, driver: { select: { fullName: true } } },
        orderBy: { expenseDate: 'asc' },
      });
    const expCols: Col[] = [
      { key: 'date', label: 'Date', type: 'date' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'source', label: 'Source' }, { key: 'category', label: 'Vendor / Category' },
      { key: 'description', label: 'Description' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'paid', label: 'Paid', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' },
    ];
    const expMap = (e: any) => ({ date: e.expenseDate, vehicle: veh(e.vehicle), source: 'Expense', category: e.category.name, description: e.expenseType, amount: n(e.amount), paid: n(e.paidAmount), balance: r2(n(e.amount) - n(e.paidAmount)) });

    switch (key) {
      case 'pnl': {
        const vehicles = await db.vehicle.findMany({ where: { isActive: true, ...vScope }, select: { id: true, regNo: true, vehicleType: true, site: { select: { name: true } } }, orderBy: { regNo: 'asc' } });
        const ids = vehicles.map((v) => v.id);
        const [trips, fuel, batteries, bServices, tyres, retreads, bills, exps, challans, emis, contractVehicles] = await Promise.all([
          db.trip.groupBy({ by: ['operatedVehicleId'], where: { operatedVehicleId: { in: ids }, status: 'ENDED', tripDate: dr }, _sum: { billingKm: true, odometerKm: true, gpsKm: true } }),
          db.fuelEntry.groupBy({ by: ['vehicleId'], where: { vehicleId: { in: ids }, entryDate: tr }, _sum: { qty: true, cost: true } }),
          db.battery.groupBy({ by: ['vehicleId'], where: { vehicleId: { in: ids }, purchaseDate: dr }, _sum: { total: true } }),
          db.batteryService.groupBy({ by: ['vehicleId'], where: { vehicleId: { in: ids }, serviceDate: dr }, _sum: { cost: true } }),
          db.tyreAllocation.findMany({ where: { vehicleId: { in: ids }, allotDate: dr, notes: { not: 'Rotation' } }, include: { tyre: { select: { price: true } } } }),
          db.tyreRetread.groupBy({ by: ['vehicleId'], where: { vehicleId: { in: ids }, sentDate: dr }, _sum: { cost: true } }),
          db.maintenanceBill.groupBy({ by: ['vehicleId'], where: { vehicleId: { in: ids }, entryDate: dr }, _sum: { total: true } }),
          db.expense.findMany({ where: { vehicleId: { in: ids }, expenseDate: dr }, select: { vehicleId: true, amount: true, category: { select: { reportGroup: true } } } }),
          db.trafficChallan.groupBy({ by: ['vehicleId'], where: { vehicleId: { in: ids }, challanDate: tr, status: 'PAID' }, _sum: { amount: true } }),
          this.prisma.emiSchedule.findMany({ where: { dueDate: dr, loan: { companyId: ctx.companyId, deletedAt: null, vehicleId: { in: ids } } }, select: { emiAmount: true, loan: { select: { vehicleId: true } } } }),
          this.prisma.contractVehicle.findMany({ where: { vehicleId: { in: ids }, contract: { companyId: ctx.companyId, deletedAt: null, status: 'ACTIVE' } }, include: { contract: { include: { vehicles: { select: { id: true } } } } } }),
        ]);
        const sumOf = <T extends Record<string, any>>(rows: T[], k: keyof T, id: string, f: string) => n(rows.find((x) => x[k] === id)?._sum?.[f]);
        const rows = vehicles.map((v) => {
          const t = trips.find((x) => x.operatedVehicleId === v.id)?._sum;
          const billingKm = n(t?.billingKm);
          const ex = (groups: (string | null)[]) => exps.filter((e) => e.vehicleId === v.id && groups.includes(e.category.reportGroup)).reduce((s, e) => s + n(e.amount), 0);
          const fuelCost = sumOf(fuel, 'vehicleId', v.id, 'cost');
          const battery = sumOf(batteries, 'vehicleId', v.id, 'total') + sumOf(bServices, 'vehicleId', v.id, 'cost') + ex(['BATTERY']);
          const tyre = tyres.filter((a) => a.vehicleId === v.id).reduce((s, a) => s + n(a.tyre.price), 0) + sumOf(retreads, 'vehicleId', v.id, 'cost') + ex(['TYRE']);
          const mechanical = sumOf(bills, 'vehicleId', v.id, 'total') + ex(['MECHANICAL']);
          const rto = ex(['RTO']) + sumOf(challans, 'vehicleId', v.id, 'amount');
          const other = ex(['OTHERS', 'DRIVER', null]);
          const emi = emis.filter((e) => e.loan.vehicleId === v.id).reduce((s, e) => s + n(e.emiAmount), 0);
          const total = fuelCost + battery + tyre + mechanical + rto + other + emi;
          const inc = contractIncome(contractVehicles.find((c) => c.vehicleId === v.id) as any, days, billingKm);
          const income = inc.rent + inc.extra;
          const odo = n(t?.odometerKm);
          const gps = n(t?.gpsKm);
          return {
            vehicle: formatVehicleNo(v.regNo), type: v.vehicleType, site: v.site?.name, totalKm: Math.round(billingKm), fuelQty: r2(sumOf(fuel, 'vehicleId', v.id, 'qty')), fuelCost: r2(fuelCost),
            battery: r2(battery), tyre: r2(tyre), mechanical: r2(mechanical), rto: r2(rto), other: r2(other), emi: r2(emi), totalExpenses: r2(total), income: r2(income), profit: r2(income - total),
            odometerKm: Math.round(odo), gpsKm: Math.round(gps), diffKm: Math.round(odo - gps),
          };
        });
        const money = ['fuelCost', 'battery', 'tyre', 'mechanical', 'rto', 'other', 'emi', 'totalExpenses', 'income', 'profit'];
        return {
          title: 'Profit & Loss (per vehicle)',
          columns: [
            { key: 'vehicle', label: 'Vehicle' }, { key: 'site', label: 'Site' }, { key: 'totalKm', label: 'Total KM', type: 'number' }, { key: 'fuelQty', label: 'Fuel Qty (L)', type: 'number' },
            { key: 'fuelCost', label: 'Fuel', type: 'money' }, { key: 'battery', label: 'Battery', type: 'money' }, { key: 'tyre', label: 'Tyre', type: 'money' }, { key: 'mechanical', label: 'Mechanical', type: 'money' },
            { key: 'rto', label: 'RTO', type: 'money' }, { key: 'other', label: 'Other', type: 'money' }, { key: 'emi', label: 'EMI', type: 'money' }, { key: 'totalExpenses', label: 'Total Expenses', type: 'money' },
            { key: 'income', label: 'Total Income', type: 'money' }, { key: 'profit', label: 'Profit / Loss', type: 'money' }, { key: 'odometerKm', label: 'Odometer KM', type: 'number' },
            { key: 'gpsKm', label: 'GPS KM', type: 'number' }, { key: 'diffKm', label: 'Difference KM', type: 'number' },
          ],
          rows,
          totals: Object.fromEntries([...money, 'totalKm', 'fuelQty', 'odometerKm', 'gpsKm', 'diffKm'].map((k) => [k, r2(rows.reduce((s, x: any) => s + n(x[k]), 0))])),
        };
      }
      case 'fuel': {
        const rows = await db.fuelEntry.findMany({ where: { entryDate: tr, ...vScope }, include: { vehicle: { select: { regNo: true } }, driver: { select: { fullName: true } }, site: { select: { name: true } }, station: { select: { name: true } }, bowser: { select: { name: true } } }, orderBy: { entryDate: 'asc' } });
        return {
          title: 'Fuel Report',
          columns: [
            { key: 'date', label: 'Date', type: 'datetime' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'driver', label: 'Driver' }, { key: 'site', label: 'Site' }, { key: 'source', label: 'Source' },
            { key: 'station', label: 'Station / Bowser' }, { key: 'fuelType', label: 'Fuel' }, { key: 'qty', label: 'Qty', type: 'number' }, { key: 'rate', label: 'Rate', type: 'money' }, { key: 'cost', label: 'Cost', type: 'money' },
            { key: 'odometer', label: 'Odometer', type: 'number' }, { key: 'km', label: 'KM', type: 'number' }, { key: 'mileage', label: 'Mileage', type: 'number' }, { key: 'payment', label: 'Payment' },
          ],
          rows: rows.map((e) => ({ date: e.entryDate, vehicle: veh(e.vehicle), driver: e.driver?.fullName, site: e.site?.name, source: e.source, station: e.station?.name ?? e.bowser?.name ?? '', fuelType: e.fuelType, qty: n(e.qty), rate: n(e.rate), cost: n(e.cost), odometer: e.odometer === null ? null : n(e.odometer), km: e.kmSinceLast === null ? null : n(e.kmSinceLast), mileage: e.mileage === null ? null : n(e.mileage), payment: e.paymentStatus })),
          totals: { qty: r2(rows.reduce((s, e) => s + n(e.qty), 0)), cost: r2(rows.reduce((s, e) => s + n(e.cost), 0)) },
        };
      }
      case 'tripsheet': {
        const rows = await db.trip.findMany({ where: { tripDate: dr, ...vScope, status: { not: 'CANCELLED' } }, include: { site: { select: { name: true } }, operatedVehicle: { select: { regNo: true } }, operatedDriver: { select: { fullName: true } } }, orderBy: [{ tripDate: 'asc' }, { scheduledStart: 'asc' }] });
        const users = new Map((await db.user.findMany({ select: { id: true, name: true } })).map((u) => [u.id, u.name]));
        return {
          title: 'Tripsheet Report',
          columns: [
            { key: 'tripNo', label: 'Trip Id' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'type', label: 'Pickup / Drop' }, { key: 'site', label: 'Site' }, { key: 'route', label: 'Route' }, { key: 'vehicle', label: 'Vehicle' },
            { key: 'driver', label: 'Driver' }, { key: 'billingKm', label: 'Billable KM', type: 'number' }, { key: 'odometerKm', label: 'Odometer KM', type: 'number' }, { key: 'gpsKm', label: 'Map-matched KM', type: 'number' },
            { key: 'tolls', label: 'Tolls', type: 'number' }, { key: 'escort', label: 'Escort' }, { key: 'startOdo', label: 'Start Odo', type: 'number' }, { key: 'endOdo', label: 'End Odo', type: 'number' },
            { key: 'createdBy', label: 'Created' }, { key: 'approval', label: 'Approved / Rejected' }, { key: 'status', label: 'Status' },
          ],
          rows: rows.map((t) => ({
            tripNo: t.tripNo, date: t.tripDate, type: t.tripType === 'PICKUP' ? 'Pickup' : 'Drop', site: t.site.name, route: t.routeName, vehicle: veh(t.operatedVehicle), driver: t.operatedDriver?.fullName ?? '',
            billingKm: t.billingKm === null ? null : n(t.billingKm), odometerKm: t.odometerKm === null ? null : n(t.odometerKm), gpsKm: t.gpsKm === null ? null : n(t.gpsKm), tolls: t.tollsCrossed, escort: t.isEscortTrip ? 'Yes' : 'No',
            startOdo: t.startOdometer === null ? null : n(t.startOdometer), endOdo: t.endOdometer === null ? null : n(t.endOdometer), createdBy: users.get(t.createdById ?? '') ?? 'System', approval: t.approvalState === 'NOT_REQUIRED' ? '—' : t.approvalState, status: t.status,
          })),
          totals: { billingKm: r2(rows.reduce((s, t) => s + n(t.billingKm), 0)), odometerKm: r2(rows.reduce((s, t) => s + n(t.odometerKm), 0)), gpsKm: r2(rows.reduce((s, t) => s + n(t.gpsKm), 0)) },
        };
      }
      case 'mechanical': {
        const [bills, exps] = await Promise.all([
          db.maintenanceBill.findMany({ where: { entryDate: dr, ...(r.siteId || !ctx.allSites ? { vehicle: vScope } : {}) }, include: { vehicle: { select: { regNo: true } }, vendor: { select: { name: true } }, items: true }, orderBy: { entryDate: 'asc' } }),
          expRows(['MECHANICAL']),
        ]);
        const rows = [
          ...bills.map((b) => ({ date: b.entryDate, vehicle: veh(b.vehicle), source: `Bill ${b.billNo ?? ''} (${b.kind.toLowerCase()})`, category: b.vendor.name, description: b.items.map((i) => i.description).join(', '), amount: n(b.total), paid: n(b.paidAmount), balance: n(b.balanceDue) })),
          ...exps.map(expMap),
        ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        return { title: 'Mechanical Expenses', columns: expCols, rows, totals: { amount: r2(rows.reduce((s, x) => s + x.amount, 0)), balance: r2(rows.reduce((s, x) => s + x.balance, 0)) } };
      }
      case 'rto': {
        const [exps, challans] = await Promise.all([
          expRows(['RTO']),
          db.trafficChallan.findMany({ where: { challanDate: tr, ...(r.siteId || !ctx.allSites ? { vehicle: vScope } : {}) }, include: { vehicle: { select: { regNo: true } } }, orderBy: { challanDate: 'asc' } }),
        ]);
        const rows = [
          ...exps.map(expMap),
          ...challans.map((c) => ({ date: c.challanDate, vehicle: formatVehicleNo(c.vehicleRegNo), source: `Challan ${c.challanNo}`, category: c.status, description: c.offence ?? '', amount: n(c.amount), paid: c.status === 'PAID' ? n(c.amount) : 0, balance: c.status === 'PAID' ? 0 : n(c.amount) })),
        ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        return { title: 'RTO Expenses', columns: expCols, rows, totals: { amount: r2(rows.reduce((s, x) => s + x.amount, 0)) } };
      }
      case 'others': {
        const rows = (await expRows(null)).map(expMap);
        return { title: 'Other Expenses', columns: expCols, rows, totals: { amount: r2(rows.reduce((s, x) => s + x.amount, 0)) } };
      }
      case 'battery-tyre': {
        const [bats, svcs, tyres, rets, exps] = await Promise.all([
          db.battery.findMany({ where: { purchaseDate: dr }, include: { vehicle: { select: { regNo: true } }, vendor: { select: { name: true } } } }),
          db.batteryService.findMany({ where: { serviceDate: dr, cost: { gt: 0 } }, include: { vehicle: { select: { regNo: true } }, battery: { select: { serialNo: true } } } }),
          db.tyre.findMany({ where: { purchaseDate: dr }, include: { item: true, vendor: { select: { name: true } } } }),
          db.tyreRetread.findMany({ where: { sentDate: dr }, include: { tyre: { select: { tyreUid: true } }, vehicle: { select: { regNo: true } }, vendor: { select: { name: true } } } }),
          expRows(['BATTERY', 'TYRE']),
        ]);
        const rows = [
          ...bats.map((b) => ({ date: b.purchaseDate, vehicle: veh(b.vehicle), source: 'Battery purchase', category: b.vendor.name, description: `${b.brand} ${b.model} · ${b.serialNo}`, amount: n(b.total), paid: b.paymentStatus === 'PAID' ? n(b.total) : 0, balance: b.paymentStatus === 'PAID' ? 0 : n(b.total) })),
          ...svcs.map((s) => ({ date: s.serviceDate, vehicle: veh(s.vehicle), source: `Battery ${s.type.toLowerCase()}`, category: s.doneBy ?? '', description: s.battery.serialNo, amount: n(s.cost), paid: n(s.cost), balance: 0 })),
          ...tyres.map((t) => ({ date: t.purchaseDate, vehicle: '', source: 'Tyre purchase', category: t.vendor?.name ?? '', description: `${t.tyreUid} · ${t.item.brand} ${t.item.size}`, amount: n(t.price), paid: n(t.paidAmount), balance: r2(n(t.price) - n(t.paidAmount)) })),
          ...rets.map((x) => ({ date: x.sentDate, vehicle: veh(x.vehicle), source: 'Tyre retread', category: x.vendor?.name ?? '', description: x.tyre.tyreUid, amount: n(x.cost), paid: n(x.cost), balance: 0 })),
          ...exps.map(expMap),
        ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        return { title: 'Battery & Tyre Expenses', columns: expCols, rows, totals: { amount: r2(rows.reduce((s, x) => s + x.amount, 0)) } };
      }
      case 'supervisor-attendance': {
        const rows = await db.attendance.findMany({ where: { kind: 'SUPERVISOR', date: dr, ...(r.siteId ? { siteId: r.siteId } : {}) }, include: { supervisor: { select: { name: true } }, site: { select: { name: true } } }, orderBy: [{ date: 'asc' }] });
        const t = (d: Date | null) => (d ? formatDateTime(d).slice(11) : '');
        return {
          title: 'Supervisor Attendance',
          columns: [
            { key: 'date', label: 'Date', type: 'date' }, { key: 'supervisor', label: 'Supervisor' }, { key: 'site', label: 'Site' }, { key: 'status', label: 'Status' }, { key: 'inTime', label: 'In Time' },
            { key: 'outTime', label: 'Out Time' }, { key: 'duration', label: 'Duration (h)', type: 'number' }, { key: 'inAddress', label: 'In Address' }, { key: 'outAddress', label: 'Out Address' },
          ],
          rows: rows.map((a) => ({
            date: a.date, supervisor: a.supervisor?.name, site: a.site?.name ?? '', status: a.code === 'P' ? 'Present' : 'Absent', inTime: t(a.checkInAt), outTime: t(a.checkOutAt),
            duration: a.checkInAt && a.checkOutAt ? r2((a.checkOutAt.getTime() - a.checkInAt.getTime()) / 3600000) : null, inAddress: a.checkInAddress ?? '', outAddress: a.checkOutAddress ?? '',
          })),
        };
      }
      case 'tyre-purchase': {
        const rows = await db.tyre.findMany({ where: { purchaseDate: dr }, include: { item: true, vendor: { select: { name: true } } }, orderBy: { purchaseDate: 'asc' } });
        return {
          title: 'Tyre Purchase',
          columns: [{ key: 'date', label: 'Purchase Date', type: 'date' }, { key: 'tyreUid', label: 'Tyre ID' }, { key: 'number', label: 'Tyre Number' }, { key: 'item', label: 'Brand / Size' }, { key: 'vendor', label: 'Vendor' }, { key: 'invoice', label: 'Invoice' }, { key: 'targetKm', label: 'Target KM', type: 'number' }, { key: 'price', label: 'Price', type: 'money' }, { key: 'paid', label: 'Paid', type: 'money' }, { key: 'status', label: 'Status' }],
          rows: rows.map((x) => ({ date: x.purchaseDate, tyreUid: x.tyreUid, number: x.tyreNumber, item: `${x.item.brand} ${x.item.size}`, vendor: x.vendor?.name ?? '', invoice: x.invoiceNo, targetKm: x.targetKm, price: n(x.price), paid: n(x.paidAmount), status: x.status })),
          totals: { price: r2(rows.reduce((s, x) => s + n(x.price), 0)) },
        };
      }
      case 'battery-purchase': {
        const rows = await db.battery.findMany({ where: { purchaseDate: dr }, include: { vehicle: { select: { regNo: true } }, vendor: { select: { name: true } } }, orderBy: { purchaseDate: 'asc' } });
        return {
          title: 'Battery Purchase',
          columns: [{ key: 'date', label: 'Purchase Date', type: 'date' }, { key: 'serial', label: 'Serial' }, { key: 'brand', label: 'Brand / Model' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'vendor', label: 'Vendor' }, { key: 'invoice', label: 'Invoice' }, { key: 'cost', label: 'Cost', type: 'money' }, { key: 'gst', label: 'GST', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }, { key: 'warranty', label: 'Warranty till', type: 'date' }, { key: 'payment', label: 'Payment' }],
          rows: rows.map((b) => ({ date: b.purchaseDate, serial: b.serialNo, brand: `${b.brand} ${b.model}`, vehicle: veh(b.vehicle), vendor: b.vendor.name, invoice: b.invoiceNo, cost: n(b.cost), gst: n(b.gstAmount), total: n(b.total), warranty: b.warrantyEnd, payment: b.paymentStatus })),
          totals: { total: r2(rows.reduce((s, b) => s + n(b.total), 0)) },
        };
      }
      case 'driver': {
        const drivers = await db.driver.findMany({ where: { isActive: true, ...vScope }, select: { id: true, fullName: true, driverCode: true, mobile: true, site: { select: { name: true } } }, orderBy: { fullName: 'asc' } });
        const ids = drivers.map((d) => d.id);
        const [trips, att, fuel, exps, adv] = await Promise.all([
          db.trip.groupBy({ by: ['operatedDriverId'], where: { operatedDriverId: { in: ids }, status: 'ENDED', tripDate: dr }, _count: { _all: true }, _sum: { billingKm: true } }),
          db.attendance.groupBy({ by: ['driverId', 'code'], where: { driverId: { in: ids }, date: dr }, _count: { _all: true } }),
          db.fuelEntry.groupBy({ by: ['driverId'], where: { driverId: { in: ids }, entryDate: tr }, _sum: { qty: true } }),
          db.expense.groupBy({ by: ['driverId'], where: { driverId: { in: ids }, expenseDate: dr }, _sum: { amount: true } }),
          db.employeeAdvance.findMany({ where: { driverId: { in: ids }, status: 'ACTIVE' }, include: { deductions: true } }),
        ]);
        const att2 = (id: string, codes: string[]) => att.filter((a) => a.driverId === id && codes.includes(a.code)).reduce((s, a) => s + a._count._all, 0);
        return {
          title: 'Driver Report',
          columns: [{ key: 'code', label: 'Driver ID' }, { key: 'name', label: 'Name' }, { key: 'mobile', label: 'Mobile' }, { key: 'site', label: 'Site' }, { key: 'present', label: 'Present', type: 'number' }, { key: 'absent', label: 'Absent', type: 'number' }, { key: 'trips', label: 'Trips', type: 'number' }, { key: 'km', label: 'KM', type: 'number' }, { key: 'fuel', label: 'Fuel filled (L)', type: 'number' }, { key: 'expenses', label: 'Expenses', type: 'money' }, { key: 'advance', label: 'Advance outstanding', type: 'money' }],
          rows: drivers.map((d) => {
            const t = trips.find((x) => x.operatedDriverId === d.id);
            const a = adv.filter((x) => x.driverId === d.id).reduce((s, x) => s + n(x.amount) - x.deductions.reduce((q, y) => q + n(y.amount), 0), 0);
            return { code: d.driverCode, name: d.fullName, mobile: d.mobile, site: d.site?.name, present: att2(d.id, ['P']) + att2(d.id, ['HD']) * 0.5, absent: att2(d.id, ['A']), trips: t?._count._all ?? 0, km: Math.round(n(t?._sum.billingKm)), fuel: r2(n(fuel.find((x) => x.driverId === d.id)?._sum.qty)), expenses: n(exps.find((x) => x.driverId === d.id)?._sum.amount), advance: r2(a) };
          }),
        };
      }
      case 'site': {
        const sites = await db.site.findMany({ where: ctx.allSites ? (r.siteId ? { id: r.siteId } : {}) : { id: { in: r.siteId ? [r.siteId] : ctx.siteIds } }, select: { id: true, name: true, code: true, zone: { select: { name: true } } } });
        const ids = sites.map((s) => s.id);
        const [veh2, drv, trips, fuel, exps, bills] = await Promise.all([
          db.vehicle.groupBy({ by: ['siteId'], where: { siteId: { in: ids }, isActive: true }, _count: { _all: true } }),
          db.driver.groupBy({ by: ['siteId'], where: { siteId: { in: ids }, isActive: true }, _count: { _all: true } }),
          db.trip.groupBy({ by: ['siteId'], where: { siteId: { in: ids }, status: 'ENDED', tripDate: dr }, _count: { _all: true }, _sum: { billingKm: true, odometerKm: true } }),
          db.fuelEntry.groupBy({ by: ['siteId'], where: { siteId: { in: ids }, entryDate: tr }, _sum: { qty: true, cost: true } }),
          db.expense.groupBy({ by: ['siteId'], where: { siteId: { in: ids }, expenseDate: dr }, _sum: { amount: true } }),
          db.maintenanceBill.findMany({ where: { entryDate: dr, vehicle: { siteId: { in: ids } } }, select: { total: true, vehicle: { select: { siteId: true } } } }),
        ]);
        const g = (rows: any[], id: string) => rows.find((x) => x.siteId === id);
        return {
          title: 'Site Report',
          columns: [{ key: 'site', label: 'Site' }, { key: 'code', label: 'Code' }, { key: 'zone', label: 'Zone' }, { key: 'vehicles', label: 'Vehicles', type: 'number' }, { key: 'drivers', label: 'Drivers', type: 'number' }, { key: 'trips', label: 'Trips', type: 'number' }, { key: 'km', label: 'KM', type: 'number' }, { key: 'fuelQty', label: 'Fuel (L)', type: 'number' }, { key: 'fuelCost', label: 'Fuel Cost', type: 'money' }, { key: 'mileage', label: 'Mileage', type: 'number' }, { key: 'expenses', label: 'Expenses', type: 'money' }, { key: 'maintenance', label: 'Maintenance', type: 'money' }],
          rows: sites.map((s) => {
            const t = g(trips, s.id);
            const f = g(fuel, s.id);
            const odo = n(t?._sum.odometerKm);
            return {
              site: s.name, code: s.code, zone: s.zone?.name ?? '', vehicles: g(veh2, s.id)?._count._all ?? 0, drivers: g(drv, s.id)?._count._all ?? 0, trips: t?._count._all ?? 0, km: Math.round(n(t?._sum.billingKm)),
              fuelQty: r2(n(f?._sum.qty)), fuelCost: r2(n(f?._sum.cost)), mileage: n(f?._sum.qty) ? r2(odo / n(f?._sum.qty)) : null, expenses: n(g(exps, s.id)?._sum.amount), maintenance: r2(bills.filter((b) => b.vehicle.siteId === s.id).reduce((q, b) => q + n(b.total), 0)),
            };
          }),
        };
      }
    }
    throw new NotFoundException(`Unknown report "${key}"`);
  }
}

@Controller()
class ReportsController {
  constructor(
    private svc: ReportsService,
    private excel: ExcelService,
    private pdf: PdfService,
    private prisma: PrismaService,
    private resources: ResourceService,
  ) {}

  @Get('reports')
  @Can('reports', 'view')
  list() {
    return REPORT_LIST;
  }

  @Get('reports/:key')
  @Can('reports', 'view')
  async run(@Ctx() ctx: RequestCtx, @Param('key') key: string, @Query() q: any, @Res({ passthrough: true }) res: Response) {
    const p = parseBody(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), siteId: z.string().optional(), search: z.string().optional(), format: z.enum(['json', 'xlsx', 'pdf']).default('json') }), q);
    if (p.from > p.to) throw new BadRequestException('"From" is after "To"');
    const rep = await this.svc.build(ctx, key, p);
    if (p.search?.trim()) {
      const s = p.search.trim().toLowerCase();
      rep.rows = rep.rows.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(s)));
    }
    if (p.format === 'json') return rep;
    if (!can(ctx, 'reports', 'export')) throw new BadRequestException('You do not have export permission on reports');
    return this.send(ctx, res, rep, `${key}-${p.from}-${p.to}`, p.format, `${formatDate(p.from)} to ${formatDate(p.to)}`);
  }

  private async send(ctx: RequestCtx, res: Response, rep: Report, name: string, format: 'xlsx' | 'pdf', sub: string) {
    const rows = rep.totals ? [...rep.rows, { ...Object.fromEntries(rep.columns.map((c) => [c.key, ''])), [rep.columns[0].key]: 'TOTAL', ...rep.totals }] : rep.rows;
    if (format === 'pdf') {
      const company = await this.prisma.company.findUnique({ where: { id: ctx.companyId } });
      const buf = await this.pdf.table(rep.title, company?.name ?? '', rep.columns, rows, sub);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`);
      res.send(buf);
      return;
    }
    const buf = await this.excel.toWorkbook(rep.title, rep.columns, rows);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`);
    res.send(buf);
  }

  // ───── Custom report builder ─────

  /** Run a report definition: module + fields + filters + optional grouping & aggregates */
  @Post('custom-reports/run')
  @Can('custom-reports', 'view')
  async runCustom(@Ctx() ctx: RequestCtx, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const p = parseBody(
      z.object({
        name: z.string().optional(),
        module: z.string().refine((m) => CUSTOM_REPORT_MODULES.includes(m), 'Module not available for custom reports'),
        fields: z.array(z.string()).min(1, 'Pick at least one field'),
        filters: z.array(z.object({ field: z.string(), op: z.enum(['eq', 'ne', 'contains', 'gt', 'gte', 'lt', 'lte']), value: z.any() })).default([]),
        groupBy: z.string().optional().nullable(),
        aggregates: z.array(z.object({ field: z.string(), fn: z.enum(['sum', 'avg', 'min', 'max', 'count']) })).default([]),
        from: z.string().optional(),
        to: z.string().optional(),
        format: z.enum(['json', 'xlsx', 'pdf']).default('json'),
      }),
      body,
    );
    const def = RESOURCES[p.module];
    if (!can(ctx, def.module, 'view')) throw new BadRequestException(`You cannot view ${def.labelPlural}`);
    const fieldDefs = p.fields.map((f) => def.fields.find((x) => x.name === f)).filter(Boolean) as typeof def.fields;
    const { rows } = await this.resources.list(p.module, ctx, { page: '1', limit: '10000', status: 'all', from: p.from, to: p.to });
    const cols = this.excel.columnsFor(def, def.fields.filter((f) => f.list || f.type !== 'children').map((f) => f.name));
    const display = (name: string, r: any) => {
      const c = cols.find((x) => x.key === name);
      return c ? ExcelService.display(c, r) : r[name];
    };
    const raw = (name: string, r: any) => {
      const f = def.fields.find((x) => x.name === name);
      return f && ['number', 'money'].includes(f.type) ? n(r[name]) : display(name, r);
    };
    const pass = (r: any) =>
      p.filters.every((f) => {
        const v = raw(f.field, r);
        const t = f.value;
        switch (f.op) {
          case 'eq': return String(v ?? '').toLowerCase() === String(t ?? '').toLowerCase();
          case 'ne': return String(v ?? '').toLowerCase() !== String(t ?? '').toLowerCase();
          case 'contains': return String(v ?? '').toLowerCase().includes(String(t ?? '').toLowerCase());
          case 'gt': return n(v) > n(t);
          case 'gte': return n(v) >= n(t);
          case 'lt': return n(v) < n(t);
          case 'lte': return n(v) <= n(t);
        }
      });
    const filtered = rows.filter(pass);
    let rep: Report;
    if (p.groupBy) {
      const groups = new Map<string, any[]>();
      for (const r of filtered) {
        const k = String(display(p.groupBy, r) ?? '—') || '—';
        groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      const gLabel = def.fields.find((f) => f.name === p.groupBy)?.label ?? p.groupBy;
      const aggs = p.aggregates.length ? p.aggregates : [{ field: p.groupBy, fn: 'count' as const }];
      rep = {
        title: p.name ?? `${def.labelPlural} by ${gLabel}`,
        columns: [{ key: '__g', label: gLabel }, ...aggs.map((a) => ({ key: `${a.fn}_${a.field}`, label: `${a.fn.toUpperCase()} ${def.fields.find((f) => f.name === a.field)?.label ?? a.field}`, type: a.fn === 'count' ? ('number' as const) : def.fields.find((f) => f.name === a.field)?.type === 'money' ? ('money' as const) : ('number' as const) }))],
        rows: [...groups.entries()].map(([k, list]) => {
          const o: any = { __g: k };
          for (const a of aggs) {
            const vals = list.map((r) => n(raw(a.field, r)));
            o[`${a.fn}_${a.field}`] = a.fn === 'count' ? list.length : a.fn === 'sum' ? r2(vals.reduce((s, v) => s + v, 0)) : a.fn === 'avg' ? r2(vals.reduce((s, v) => s + v, 0) / Math.max(vals.length, 1)) : a.fn === 'min' ? Math.min(...vals) : Math.max(...vals);
          }
          return o;
        }),
      };
    } else {
      rep = {
        title: p.name ?? def.labelPlural,
        columns: fieldDefs.map((f) => ({ key: f.name, label: f.label, type: ['number', 'money'].includes(f.type) ? f.type : undefined })),
        rows: filtered.map((r) => Object.fromEntries(fieldDefs.map((f) => [f.name, raw(f.name, r)]))),
        totals: Object.fromEntries(fieldDefs.filter((f) => f.type === 'money' || f.type === 'number').map((f) => [f.name, r2(filtered.reduce((s, r) => s + n(r[f.name]), 0))])),
      };
    }
    if (p.format === 'json') return { ...rep, count: filtered.length };
    return this.send(ctx, res, rep, (p.name ?? 'custom-report').replace(/[^\w-]+/g, '_'), p.format, p.from && p.to ? `${formatDate(p.from)} to ${formatDate(p.to)}` : todayIST());
  }

  /** Save (create / update) a report definition */
  @Post('custom-reports/save')
  @Can('custom-reports', 'add')
  async save(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(z.object({ id: z.string().optional(), name: z.string().trim().min(2), module: z.string().refine((m) => CUSTOM_REPORT_MODULES.includes(m)), definition: z.record(z.any()), isShared: z.boolean().default(true) }), body);
    const db = this.prisma.forTenant(ctx);
    const data = { name: p.name, module: p.module, definition: p.definition, isShared: p.isShared };
    if (p.id) {
      const ex = await db.customReport.findFirst({ where: { id: p.id } });
      if (!ex) throw new NotFoundException('Report not found');
      return db.customReport.update({ where: { id: p.id }, data });
    }
    return db.customReport.create({ data: { ...data, companyId: ctx.companyId } });
  }

  @Get('custom-reports/:id/definition')
  @Can('custom-reports', 'view')
  async definition(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const r = await this.prisma.forTenant(ctx).customReport.findFirst({ where: { id } });
    if (!r) throw new NotFoundException('Report not found');
    return r;
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService], exports: [ReportsService] })
export class ReportsModule {}
