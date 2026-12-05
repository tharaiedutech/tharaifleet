import { BadRequestException, Body, Controller, Get, Injectable, Module, OnModuleInit, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { formatVehicleNo, normalizeVehicleNo, todayIST } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService, type TenantClient } from '../../common/prisma/prisma.service';
import { dateOnly, istDayEnd, istDayStart } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { monthDays } from '../attendance/attendance.module';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;

export function paymentStatus(cost: number, paid: number): 'PAID' | 'PARTIAL' | 'UNPAID' {
  if (paid <= 0) return 'UNPAID';
  return paid + 0.005 >= cost ? 'PAID' : 'PARTIAL';
}

/** Litres in a bowser = stock-in − fills dispensed (optionally excluding one fuel entry being edited) */
export async function bowserBalance(db: TenantClient, bowserId: string, excludeEntryId?: string) {
  const [inn, out] = await Promise.all([
    db.bowserEntry.aggregate({ where: { bowserId }, _sum: { qty: true } }),
    db.fuelEntry.aggregate({ where: { bowserId, source: 'BOWSER', ...(excludeEntryId ? { id: { not: excludeEntryId } } : {}) }, _sum: { qty: true } }),
  ]);
  return r2(n(inn._sum.qty) - n(out._sum.qty));
}

/**
 * Odometer / mileage for one fuel entry, from the vehicle's earlier fills:
 *  kmSinceLast = odometer − previous fill's odometer
 *  mileage (full tank only) = km since previous FULL fill ÷ litres filled since then (incl. this fill)
 */
async function mileageFields(db: TenantClient, e: { id?: string; vehicleId: string; entryDate: Date; odometer: any; qty: any; isFullTank: boolean }) {
  const out = { prevOdometer: null as number | null, kmSinceLast: null as number | null, mileage: null as number | null };
  if (e.odometer === null || e.odometer === undefined) return out;
  const odo = n(e.odometer);
  const prior = await db.fuelEntry.findMany({
    where: { vehicleId: e.vehicleId, entryDate: { lt: e.entryDate }, odometer: { not: null }, ...(e.id ? { id: { not: e.id } } : {}) },
    orderBy: { entryDate: 'desc' },
    take: 30,
    select: { odometer: true, qty: true, isFullTank: true, entryDate: true },
  });
  if (!prior.length) return out;
  out.prevOdometer = n(prior[0].odometer);
  if (odo < out.prevOdometer) throw new BadRequestException({ message: `Odometer ${odo} is less than the previous fill (${out.prevOdometer})`, errors: { odometer: `Must be ≥ ${out.prevOdometer}` } });
  out.kmSinceLast = r2(odo - out.prevOdometer);
  if (e.isFullTank) {
    let litres = n(e.qty);
    for (const p of prior) {
      if (p.isFullTank) {
        const km = odo - n(p.odometer);
        if (km > 0 && litres > 0) out.mileage = r2(km / litres);
        break;
      }
      litres += n(p.qty);
    }
  }
  return out;
}

@Injectable()
class FuelHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private prisma: PrismaService,
  ) {}

  onModuleInit() {
    const remaining = (rows: any[]) => rows.forEach((r) => (r.remainingAmount = r2(Math.max(n(r.cost) - n(r.paidAmount), 0))));

    this.hooks.register('fuel-entries', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (!existing) data.isFullTank ??= true;
        const qty = n(m.qty);
        const cost = r2(qty * n(m.rate));
        data.cost = cost;
        const paid = n(m.paidAmount);
        if (paid > cost + 0.005) throw new BadRequestException({ message: 'Paid amount is more than the cost', errors: { paidAmount: 'Cannot exceed cost' } });
        data.paymentStatus = paymentStatus(cost, paid);
        if (m.source === 'STATION') data.bowserId = null;
        if (m.source === 'BOWSER') {
          data.stationId = null;
          if (!m.bowserId) throw new BadRequestException({ message: 'Select the bowser', errors: { bowserId: 'Required for bowser fills' } });
          const bowser = await db.bowser.findFirst({ where: { id: m.bowserId } });
          if (!bowser) throw new BadRequestException('Bowser not found');
          if (bowser.fuelType !== m.fuelType) throw new BadRequestException({ message: `This bowser carries ${bowser.fuelType.toLowerCase()}`, errors: { fuelType: 'Does not match the bowser' } });
          const bal = await bowserBalance(db, m.bowserId, existing?.id);
          if (qty > bal) throw new BadRequestException({ message: `Bowser has only ${bal} L left`, errors: { qty: `Max ${bal} L` } });
        }
        if (!m.siteId && m.vehicleId) {
          const v = await db.vehicle.findFirst({ where: { id: m.vehicleId }, select: { siteId: true } });
          if (v?.siteId) data.siteId = v.siteId;
        }
        Object.assign(data, await mileageFields(db, { id: existing?.id, vehicleId: m.vehicleId, entryDate: new Date(m.entryDate), odometer: m.odometer, qty: m.qty, isFullTank: m.isFullTank ?? true }));
      },
      async afterSave({ db }, row) {
        if (row.odometer) {
          await db.vehicle.updateMany({ where: { id: row.vehicleId, OR: [{ currentOdometer: null }, { currentOdometer: { lt: row.odometer } }] }, data: { currentOdometer: row.odometer } });
        }
        // the next fill's mileage depends on this one — recompute it
        const next = await db.fuelEntry.findFirst({ where: { vehicleId: row.vehicleId, entryDate: { gt: row.entryDate }, odometer: { not: null } }, orderBy: { entryDate: 'asc' } });
        if (next) {
          const f = await mileageFields(db, { id: next.id, vehicleId: next.vehicleId, entryDate: next.entryDate, odometer: next.odometer, qty: next.qty, isFullTank: next.isFullTank }).catch(() => null);
          if (f) await db.fuelEntry.update({ where: { id: next.id }, data: f });
        }
      },
      decorate: remaining,
    });

    this.hooks.register('bowser-entries', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const cost = r2(n(m.qty) * n(m.rate));
        data.cost = cost;
        const paid = n(m.paidAmount);
        if (paid > cost + 0.005) throw new BadRequestException({ message: 'Paid amount is more than the cost', errors: { paidAmount: 'Cannot exceed cost' } });
        data.paymentStatus = paymentStatus(cost, paid);
        const bowser = await db.bowser.findFirst({ where: { id: m.bowserId } });
        if (!bowser) throw new BadRequestException('Bowser not found');
        if (bowser.fuelType !== m.fuelType) throw new BadRequestException({ message: `This bowser carries ${bowser.fuelType.toLowerCase()}`, errors: { fuelType: 'Does not match the bowser' } });
        const bal = await bowserBalance(db, bowser.id);
        const after = bal - n(existing?.qty) + n(m.qty);
        if (after > n(bowser.capacityL) + 0.5) throw new BadRequestException({ message: `Exceeds bowser capacity (${n(bowser.capacityL)} L, current ${bal} L)`, errors: { qty: 'Over capacity' } });
      },
      async beforeDelete({ db }, e) {
        const bal = await bowserBalance(db, e.bowserId);
        if (bal - n(e.qty) < -0.01) throw new BadRequestException('Fuel from this stock entry has already been dispensed');
      },
      decorate: remaining,
    });

    const prisma = this.prisma;
    this.hooks.register('bowsers', {
      async decorate(rows, { db }) {
        for (const r of rows) r.balanceL = await bowserBalance(db, r.id);
      },
    });

    this.hooks.register('fuel-stations', {
      include: { sites: { include: { site: { select: { name: true } } } } },
      decorate(rows) {
        for (const r of rows) {
          r.siteIds = (r.sites ?? []).map((s: any) => s.siteId);
          r.siteNames = (r.sites ?? []).map((s: any) => s.site?.name).join(', ');
          delete r.sites;
        }
      },
      async afterSave(_h, row, extras) {
        if (!extras.siteIds) return;
        await prisma.fuelStationSite.deleteMany({ where: { stationId: row.id } });
        if (extras.siteIds.length) await prisma.fuelStationSite.createMany({ data: (extras.siteIds as string[]).map((siteId) => ({ stationId: row.id, siteId })) });
      },
      extraWhere(q) {
        return q.siteId ? { sites: { some: { siteId: q.siteId } } } : undefined;
      },
    });

    this.hooks.register('fuel-card', {
      include: { fuelEntry: { select: { id: true } } },
      decorate(rows) {
        for (const r of rows) {
          r.linked = r.fuelEntry ? 'Created' : '—';
          delete r.fuelEntry;
        }
      },
      async beforeSave({ db }, data) {
        if (data.vehicleRegNo && !data.vehicleId) {
          const v = await db.vehicle.findFirst({ where: { regNo: normalizeVehicleNo(data.vehicleRegNo) }, select: { id: true } });
          if (v) data.vehicleId = v.id;
        }
      },
    });
  }
}

/** Minimal RFC-4180 CSV parser (quotes, commas, CRLF) */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** "04-12-2026 14:35" / "04/12/2026" / ISO → Date (IST) */
function parseIstDateTime(s: string): Date | null {
  const t = s.trim();
  let m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${(m[4] ?? '00').padStart(2, '0')}:${m[5] ?? '00'}:${m[6] ?? '00'}+05:30`;
    const d = new Date(iso);
    return isNaN(d.getTime()) ? null : d;
  }
  m = t.match(/^\d{4}-\d{2}-\d{2}/);
  if (m) {
    const d = new Date(t.length === 10 ? t + 'T00:00:00+05:30' : t);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

const productToFuel = (p: string) => {
  const s = p.toUpperCase();
  if (/HSD|DIESEL|SPEED ?97 D/.test(s)) return 'DIESEL' as const;
  if (/MS|PETROL|SPEED/.test(s)) return 'PETROL' as const;
  if (/CNG/.test(s)) return 'CNG' as const;
  return null;
};

@Injectable()
export class FuelService {
  constructor(private prisma: PrismaService) {}

  scope(ctx: RequestCtx, siteId?: string) {
    if (siteId) return { siteId };
    return ctx.allSites ? {} : { siteId: { in: ctx.siteIds } };
  }

  async dashboard(ctx: RequestCtx, q: { from: string; to: string; siteId?: string }) {
    const db = this.prisma.forTenant(ctx);
    const where = { entryDate: { gte: istDayStart(q.from), lte: istDayEnd(q.to) }, ...this.scope(ctx, q.siteId) };
    const [tot, byType, entries, km, bowsers, recent] = await Promise.all([
      db.fuelEntry.aggregate({ where, _sum: { qty: true, cost: true }, _count: { _all: true } }),
      db.fuelEntry.groupBy({ by: ['fuelType'], where, _sum: { qty: true, cost: true }, _count: { _all: true } }),
      db.fuelEntry.findMany({ where, select: { qty: true, cost: true, entryMode: true, source: true, station: { select: { supplierName: true } }, fuelCardTxn: { select: { provider: true } } } }),
      db.trip.aggregate({ where: { status: 'ENDED', tripDate: { gte: dateOnly(q.from)!, lte: dateOnly(q.to)! }, ...this.scope(ctx, q.siteId) }, _sum: { odometerKm: true, billingKm: true } }),
      db.bowser.findMany({ where: { isActive: true }, include: { vehicle: { select: { regNo: true } } } }),
      db.fuelEntry.findMany({
        where,
        orderBy: { entryDate: 'desc' },
        take: 15,
        include: { vehicle: { select: { regNo: true } }, driver: { select: { fullName: true } }, station: { select: { name: true, supplierName: true } }, bowser: { select: { name: true } } },
      }),
    ]);
    const qty = n(tot._sum.qty);
    const cost = n(tot._sum.cost);
    const totalKm = n(km._sum.odometerKm) || n(km._sum.billingKm);
    const providers: Record<string, { provider: string; qty: number; cost: number; manual: number; auto: number }> = {};
    for (const e of entries) {
      const p = e.source === 'BOWSER' ? 'Bowser' : e.fuelCardTxn?.provider ?? e.station?.supplierName ?? 'Other';
      providers[p] ??= { provider: p, qty: 0, cost: 0, manual: 0, auto: 0 };
      providers[p].qty += n(e.qty);
      providers[p].cost += n(e.cost);
      providers[p][e.entryMode === 'AUTO' ? 'auto' : 'manual']++;
    }
    const bowserStock = [];
    for (const b of bowsers) {
      const used = await db.fuelEntry.aggregate({ where: { bowserId: b.id, entryDate: { gte: istDayStart(q.from), lte: istDayEnd(q.to) } }, _sum: { qty: true } });
      bowserStock.push({ id: b.id, name: b.name, vehicle: formatVehicleNo(b.vehicle.regNo), fuelType: b.fuelType, capacity: n(b.capacityL), balance: await bowserBalance(db, b.id), usedInPeriod: n(used._sum.qty) });
    }
    return {
      totals: { qty: r2(qty), fills: tot._count._all, cost: r2(cost), avgRate: qty ? r2(cost / qty) : 0, totalKm: Math.round(totalKm), mileage: qty ? r2(totalKm / qty) : 0 },
      byType: Object.fromEntries(byType.map((t) => [t.fuelType, { qty: r2(n(t._sum.qty)), cost: r2(n(t._sum.cost)), fills: t._count._all }])),
      bowsers: bowserStock,
      providers: Object.values(providers).map((p) => ({ ...p, qty: r2(p.qty), cost: r2(p.cost) })),
      recent: recent.map((e) => ({
        id: e.id, entryDate: e.entryDate, vehicle: formatVehicleNo(e.vehicle.regNo), driver: e.driver?.fullName, fuelType: e.fuelType, qty: n(e.qty), rate: n(e.rate), cost: n(e.cost),
        odometer: e.odometer === null ? null : n(e.odometer), mileage: e.mileage === null ? null : n(e.mileage), provider: e.source === 'BOWSER' ? e.bowser?.name : e.station?.supplierName ?? e.station?.name ?? 'Fuel card',
      })),
    };
  }

  /** Per vehicle per day: KM, trips, fuel — feeds Mileage Report and Fuel Calendar */
  async monthly(ctx: RequestCtx, q: { month: string; siteId?: string }) {
    const days = monthDays(q.month);
    const db = this.prisma.forTenant(ctx);
    const from = days[0].date;
    const to = days[days.length - 1].date;
    const vehicles = await db.vehicle.findMany({
      where: { isActive: true, ...this.scope(ctx, q.siteId) },
      select: { id: true, regNo: true, vehicleType: true, targetMileage: true, site: { select: { name: true } } },
      orderBy: { regNo: 'asc' },
    });
    const ids = vehicles.map((v) => v.id);
    const [trips, fuel] = await Promise.all([
      db.trip.findMany({ where: { operatedVehicleId: { in: ids }, status: 'ENDED', tripDate: { gte: dateOnly(from)!, lte: dateOnly(to)! } }, select: { operatedVehicleId: true, tripDate: true, odometerKm: true, billingKm: true } }),
      db.fuelEntry.findMany({ where: { vehicleId: { in: ids }, entryDate: { gte: istDayStart(from), lte: istDayEnd(to) } }, select: { vehicleId: true, entryDate: true, qty: true, cost: true, mileage: true } }),
    ]);
    const cell = (m: Map<string, any>, k: string) => m.get(k) ?? m.set(k, { km: 0, trips: 0, fuelQty: 0, fuelCost: 0, fills: 0 }).get(k);
    const map = new Map<string, any>();
    for (const t of trips) {
      const c = cell(map, `${t.operatedVehicleId}|${t.tripDate.toISOString().slice(0, 10)}`);
      c.km += n(t.odometerKm ?? t.billingKm);
      c.trips++;
    }
    const mileages = new Map<string, number[]>();
    for (const f of fuel) {
      const d = new Date(f.entryDate.getTime() + 330 * 60000).toISOString().slice(0, 10);
      const c = cell(map, `${f.vehicleId}|${d}`);
      c.fuelQty += n(f.qty);
      c.fuelCost += n(f.cost);
      c.fills++;
      if (f.mileage !== null) mileages.set(f.vehicleId, [...(mileages.get(f.vehicleId) ?? []), n(f.mileage)]);
    }
    let tKm = 0, tQty = 0, tCost = 0, tTrips = 0;
    const rows = vehicles.map((v) => {
      const cells: Record<string, any> = {};
      let km = 0, qty = 0, cost = 0, tripsN = 0, fills = 0;
      for (const d of days) {
        const c = map.get(`${v.id}|${d.date}`);
        if (!c) continue;
        km += c.km;
        qty += c.fuelQty;
        cost += c.fuelCost;
        tripsN += c.trips;
        fills += c.fills;
        const code = c.trips && c.fills ? 'TRIPS_FUEL' : c.trips ? 'TRIPS' : c.fills ? 'FUEL' : undefined;
        cells[d.date] = { ...c, km: Math.round(c.km), fuelQty: r2(c.fuelQty), fuelCost: r2(c.fuelCost), code };
      }
      const ms = mileages.get(v.id) ?? [];
      tKm += km;
      tQty += qty;
      tCost += cost;
      tTrips += tripsN;
      return {
        id: v.id,
        name: formatVehicleNo(v.regNo),
        sub: [v.vehicleType, v.site?.name].filter(Boolean).join(' · '),
        cells,
        summary: {
          targetMileage: v.targetMileage === null ? null : n(v.targetMileage),
          avgMileage: ms.length ? r2(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
          overallMileage: qty ? r2(km / qty) : null,
          fuelQty: r2(qty),
          fuelCost: r2(cost),
          fills,
          km: Math.round(km),
          trips: tripsN,
        },
      };
    });
    return { days, rows, totals: { km: Math.round(tKm), fuelQty: r2(tQty), fuelCost: r2(tCost), trips: tTrips } };
  }

  /** BPCL / fuel-card statement CSV → upsert transactions by Txn ID */
  async importCard(ctx: RequestCtx, buf: Buffer, provider: string) {
    const rows = parseCsv(buf.toString('utf8').replace(/^﻿/, ''));
    if (rows.length < 2) throw new BadRequestException('The CSV has no data rows');
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (...names: string[]) => head.findIndex((h) => names.some((x) => h === x || h.includes(x)));
    const idx = {
      date: col('transaction date', 'txn date', 'date'),
      product: col('product'),
      qty: col('quantity', 'qty', 'volume'),
      rate: col('rate', 'price'),
      amount: col('amount'),
      vehicle: col('vehicle'),
      station: col('station', 'outlet', 'ro name'),
      location: col('location', 'city'),
      wallet: col('wallet'),
      balance: col('balance'),
      txn: col('txn id', 'transaction id', 'transaction no', 'reference'),
    };
    for (const k of ['date', 'qty', 'amount', 'txn'] as const) if (idx[k] < 0) throw new BadRequestException(`Column for "${k}" not found. Expected headers like: Transaction Date, Product, Quantity, Rate, Amount, Vehicle Number, Station, Location, Wallet, Wallet Balance, Transaction ID`);
    const db = this.prisma.forTenant(ctx);
    const vehicles = await db.vehicle.findMany({ select: { id: true, regNo: true } });
    const byReg = new Map(vehicles.map((v) => [v.regNo, v.id]));
    const num = (s?: string) => Number(String(s ?? '').replace(/[₹,\s]/g, '')) || 0;
    let created = 0, updated = 0;
    const errors: { row: number; error: string }[] = [];
    for (const [i, r] of rows.slice(1).entries()) {
      const txnId = r[idx.txn]?.trim();
      const txnDate = parseIstDateTime(r[idx.date] ?? '');
      if (!txnId || !txnDate) {
        errors.push({ row: i + 2, error: !txnId ? 'Missing transaction ID' : `Bad date "${r[idx.date]}"` });
        continue;
      }
      const reg = idx.vehicle >= 0 ? normalizeVehicleNo(r[idx.vehicle] ?? '') : '';
      const qty = num(r[idx.qty]);
      const amount = num(r[idx.amount]);
      const data = {
        txnDate,
        product: idx.product >= 0 ? r[idx.product]?.trim() || 'HSD' : 'HSD',
        qty,
        rate: idx.rate >= 0 ? num(r[idx.rate]) : qty ? r2(amount / qty) : 0,
        amount,
        vehicleRegNo: reg || null,
        vehicleId: reg ? byReg.get(reg) ?? null : null,
        stationName: idx.station >= 0 ? r[idx.station]?.trim() || null : null,
        location: idx.location >= 0 ? r[idx.location]?.trim() || null : null,
        wallet: idx.wallet >= 0 ? r[idx.wallet]?.trim() || null : null,
        walletBalance: idx.balance >= 0 ? num(r[idx.balance]) : null,
        rawPayload: Object.fromEntries(head.map((h, j) => [h, r[j]])),
      };
      const ex = await db.fuelCardTxn.findFirst({ where: { provider, txnId } });
      if (ex) {
        await db.fuelCardTxn.update({ where: { id: ex.id }, data });
        updated++;
      } else {
        await db.fuelCardTxn.create({ data: { ...data, companyId: ctx.companyId, provider, txnId } });
        created++;
      }
    }
    return { created, updated, errors };
  }

  /** Card transactions with a known vehicle and no fuel entry yet → auto fuel entries (paid by card) */
  async cardToEntries(ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const txns = await db.fuelCardTxn.findMany({ where: { vehicleId: { not: null }, fuelEntry: { is: null } }, include: { vehicle: { select: { siteId: true, fuelType: true } } } });
    let created = 0;
    const skipped: string[] = [];
    for (const t of txns) {
      const fuelType = productToFuel(t.product) ?? t.vehicle?.fuelType;
      if (!fuelType) {
        skipped.push(t.txnId);
        continue;
      }
      await db.fuelEntry.create({
        data: {
          companyId: ctx.companyId, entryDate: t.txnDate, source: 'FUEL_CARD', entryMode: 'AUTO', fuelCardTxnId: t.id, vehicleId: t.vehicleId!,
          siteId: t.vehicle?.siteId, fuelType, qty: t.qty, rate: t.rate, cost: t.amount, paidAmount: t.amount, paymentStatus: 'PAID', isFullTank: false,
          billNo: t.txnId, remarks: [t.stationName, t.location].filter(Boolean).join(', ') || null,
        },
      });
      created++;
    }
    return { created, skipped: skipped.length, unmatchedVehicles: await db.fuelCardTxn.count({ where: { vehicleId: null } }) };
  }
}

const Range = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), siteId: z.string().optional() });

@Controller('fuel')
class FuelController {
  constructor(
    private svc: FuelService,
    private prisma: PrismaService,
  ) {}

  @Get('dashboard')
  @Can('fuel.dashboard', 'view')
  dashboard(@Ctx() ctx: RequestCtx, @Query() q: any) {
    return this.svc.dashboard(ctx, parseBody(Range, q));
  }

  @Get('monthly')
  @Can('fuel.mileage', 'view')
  monthly(@Ctx() ctx: RequestCtx, @Query() q: any) {
    return this.svc.monthly(ctx, parseBody(z.object({ month: z.string(), siteId: z.string().optional() }), q));
  }

  @Get('calendar')
  @Can('fuel.calendar', 'view')
  calendar(@Ctx() ctx: RequestCtx, @Query() q: any) {
    return this.svc.monthly(ctx, parseBody(z.object({ month: z.string(), siteId: z.string().optional() }), q));
  }

  @Get('bowser-stock')
  @Can('bowser-entries', 'view')
  async bowserStock(@Ctx() ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const bowsers = await db.bowser.findMany({ where: { isActive: true }, include: { vehicle: { select: { regNo: true } } }, orderBy: { name: 'asc' } });
    const out = [];
    for (const b of bowsers) out.push({ id: b.id, name: b.name, vehicle: formatVehicleNo(b.vehicle.regNo), fuelType: b.fuelType, capacity: n(b.capacityL), balance: await bowserBalance(db, b.id) });
    return out;
  }

  @Post('card/import')
  @Can('fuel-card', 'add')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  importCard(@Ctx() ctx: RequestCtx, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: any) {
    if (!file) throw new BadRequestException('Attach the CSV statement as "file"');
    return this.svc.importCard(ctx, file.buffer, (body?.provider as string) || 'BPCL');
  }

  @Post('card/create-entries')
  @Can('fuel-entries', 'add')
  cardToEntries(@Ctx() ctx: RequestCtx) {
    return this.svc.cardToEntries(ctx);
  }

  @Get('today')
  @Can('fuel-entries', 'view')
  today(@Ctx() ctx: RequestCtx) {
    const t = todayIST();
    return this.prisma.forTenant(ctx).fuelEntry.findMany({ where: { entryDate: { gte: istDayStart(t), lte: istDayEnd(t) }, ...this.svc.scope(ctx) }, include: { vehicle: { select: { regNo: true } } }, orderBy: { entryDate: 'desc' } });
  }
}

@Module({ controllers: [FuelController], providers: [FuelHooks, FuelService] })
export class FuelModule {}
