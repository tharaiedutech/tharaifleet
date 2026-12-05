import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { formatVehicleNo, positionsFor, todayIST, TYRE_POSITIONS } from '@tharai/shared';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService, type TenantClient } from '../../common/prisma/prisma.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { monthDays } from '../attendance/attendance.module';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const POS_LABEL = Object.fromEntries(TYRE_POSITIONS.map((p) => [p.value, p.label]));

/** Running KM per tyre = Σ over fitments of (removal KM, or vehicle's current odometer if still fitted) − fitment KM */
export async function runningKm(db: TenantClient, tyreIds: string[]) {
  const allocs = await db.tyreAllocation.findMany({ where: { tyreId: { in: tyreIds } }, include: { vehicle: { select: { currentOdometer: true } } } });
  const out = new Map<string, number>();
  for (const a of allocs) {
    const end = a.removalKm !== null ? n(a.removalKm) : n(a.vehicle.currentOdometer);
    out.set(a.tyreId, (out.get(a.tyreId) ?? 0) + Math.max(end - n(a.fitmentKm), 0));
  }
  return out;
}

/** Close the tyre's open fitment (if any) */
async function closeFitment(db: TenantClient, tyreId: string, reason: string, date: Date, km?: number | null) {
  const open = await db.tyreAllocation.findFirst({ where: { tyreId, removedAt: null }, include: { vehicle: { select: { currentOdometer: true } } } });
  if (!open) return null;
  const removalKm = km ?? n(open.vehicle.currentOdometer);
  if (removalKm < n(open.fitmentKm)) throw new BadRequestException(`Removal KM ${removalKm} is below the fitment KM ${n(open.fitmentKm)}`);
  await db.tyreAllocation.update({ where: { id: open.id }, data: { removedAt: date, removalKm, removalReason: reason } });
  return open;
}

async function refreshRunning(db: TenantClient, tyreId: string) {
  const km = (await runningKm(db, [tyreId])).get(tyreId) ?? 0;
  await db.tyre.update({ where: { id: tyreId }, data: { runningKm: km } });
}

async function scopeName(db: TenantClient, level: string | null, id: string | null) {
  if (!level || !id) return null;
  const m = level === 'ZONE' ? db.zone : level === 'SITE' ? db.site : level === 'ROUTE' ? db.route : db.branch;
  const r = await (m as any).findFirst({ where: { id }, select: { name: true } });
  return r ? `${level[0] + level.slice(1).toLowerCase()}: ${r.name}` : null;
}

@Injectable()
class TyreHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}

  onModuleInit() {
    this.hooks.register('tyres', {
      include: { item: { select: { brand: true, size: true } } },
      beforeSave(_h, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (!existing) data.status = 'IN_STOCK';
        if (n(m.paidAmount) > n(m.price) + 0.005) throw new BadRequestException({ message: 'Paid is more than the price', errors: { paidAmount: 'Cannot exceed price' } });
      },
      async decorate(rows, { db }) {
        const km = await runningKm(db, rows.map((r) => r.id));
        const vehIds = [...new Set(rows.map((r) => r.currentVehicleId).filter(Boolean))];
        const vehs = await db.vehicle.findMany({ where: { id: { in: vehIds } }, select: { id: true, regNo: true } });
        const reg = new Map(vehs.map((v) => [v.id, formatVehicleNo(v.regNo)]));
        for (const r of rows) {
          r.runningKm = Math.round(km.get(r.id) ?? n(r.runningKm));
          r.costPerKm = r.runningKm ? r2(n(r.price) / r.runningKm) : null;
          r.currentVehicle = r.currentVehicleId ? reg.get(r.currentVehicleId) ?? '' : '';
          r.location = r.status === 'DISTRIBUTED' ? await scopeName(db, r.locationLevel, r.locationId) : null;
        }
      },
      async beforeDelete({ db }, t) {
        if (await db.tyreAllocation.count({ where: { tyreId: t.id } })) throw new BadRequestException('Tyre has been fitted to vehicles — scrap it instead of deleting');
      },
    });

    this.hooks.register('tyre-distributions', {
      async beforeSave({ db }, data, _x, existing) {
        if (existing) throw new BadRequestException('Distribution records cannot be edited — record a new distribution');
        const t = await db.tyre.findFirst({ where: { id: data.tyreId } });
        if (!t) throw new BadRequestException('Tyre not found');
        if (!['IN_STOCK', 'DISTRIBUTED', 'RETREADED'].includes(t.status)) throw new BadRequestException(`Tyre ${t.tyreUid} is ${t.status.replace('_', ' ').toLowerCase()} and cannot be distributed`);
        if (!(await scopeName(db, data.level, data.targetId))) throw new BadRequestException({ message: `Select a valid ${String(data.level).toLowerCase()}`, errors: { targetId: 'Not found' } });
      },
      async afterSave({ db }, row) {
        await db.tyre.update({ where: { id: row.tyreId }, data: { status: 'DISTRIBUTED', locationLevel: row.level, locationId: row.targetId } });
      },
      async decorate(rows, { db }) {
        for (const r of rows) r.targetName = await scopeName(db, r.level, r.targetId);
      },
    });

    this.hooks.register('tyre-allocations', {
      async beforeSave({ db }, data, _x, existing) {
        if (existing) {
          if (existing.removedAt) throw new BadRequestException('A removed fitment cannot be edited');
          for (const k of ['tyreId', 'vehicleId', 'position']) if (k in data && data[k] !== existing[k]) throw new BadRequestException('Use Remove / Rotate on the Allocation page to move a tyre');
          return;
        }
        const t = await db.tyre.findFirst({ where: { id: data.tyreId } });
        if (!t) throw new BadRequestException('Tyre not found');
        if (['SCRAPPED', 'AT_RETREAD'].includes(t.status)) throw new BadRequestException(`Tyre ${t.tyreUid} is ${t.status.replace('_', ' ').toLowerCase()}`);
        const v = await db.vehicle.findFirst({ where: { id: data.vehicleId }, select: { noOfWheels: true, currentOdometer: true, regNo: true } });
        if (!v) throw new BadRequestException('Vehicle not found');
        if (!positionsFor(v.noOfWheels).includes(data.position)) throw new BadRequestException({ message: `${formatVehicleNo(v.regNo)} has no ${POS_LABEL[data.position]} position`, errors: { position: 'Not on this vehicle' } });
        const occupied = await db.tyreAllocation.findFirst({ where: { vehicleId: data.vehicleId, position: data.position, removedAt: null }, include: { tyre: { select: { tyreUid: true } } } });
        if (occupied && occupied.tyreId !== data.tyreId) throw new BadRequestException({ message: `${POS_LABEL[data.position]} already has tyre ${occupied.tyre.tyreUid} — remove or rotate it first`, errors: { position: 'Occupied' } });
        if (n(data.fitmentKm) > n(v.currentOdometer) + 50000) throw new BadRequestException({ message: 'Fitment KM is far above the vehicle odometer — please check', errors: { fitmentKm: 'Check the reading' } });
        await closeFitment(db, data.tyreId, 'TRANSFER', data.allotDate);
      },
      async afterSave({ db }, row, _x, existing) {
        if (existing) return;
        await db.tyre.update({ where: { id: row.tyreId }, data: { status: 'IN_USE', currentVehicleId: row.vehicleId, currentPosition: row.position, locationLevel: null, locationId: null } });
        await refreshRunning(db, row.tyreId);
      },
      async decorate(rows, { db }) {
        const vehs = await db.vehicle.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.vehicleId))] } }, select: { id: true, currentOdometer: true } });
        const odo = new Map(vehs.map((v) => [v.id, n(v.currentOdometer)]));
        for (const r of rows) r.kmRun = Math.max(Math.round((r.removalKm ?? odo.get(r.vehicleId) ?? 0) - n(r.fitmentKm)), 0);
      },
      async beforeDelete({ db }, a) {
        if (a.removedAt) throw new BadRequestException('History records cannot be deleted');
        await db.tyre.update({ where: { id: a.tyreId }, data: { status: 'IN_STOCK', currentVehicleId: null, currentPosition: null } });
      },
    });

    this.hooks.register('tyre-inspections', {
      async beforeSave({ db }, data) {
        if (data.tyreId && !data.vehicleId) {
          const t = await db.tyre.findFirst({ where: { id: data.tyreId }, select: { currentVehicleId: true } });
          if (t?.currentVehicleId) data.vehicleId = t.currentVehicleId;
        }
      },
    });

    this.hooks.register('tyre-retreads', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const t = await db.tyre.findFirst({ where: { id: m.tyreId } });
        if (!t) throw new BadRequestException('Tyre not found');
        if (!existing) {
          if (t.status === 'SCRAPPED') throw new BadRequestException('Tyre is scrapped');
          if (t.status === 'AT_RETREAD') throw new BadRequestException('Tyre is already at the retreader');
          if (t.currentVehicleId && !m.vehicleId) data.vehicleId = t.currentVehicleId;
          await closeFitment(db, t.id, 'RETREAD', m.sentDate);
        }
        if (m.status === 'RECEIVED' && !m.receivedDate) throw new BadRequestException({ message: 'Enter the received date', errors: { receivedDate: 'Required when received' } });
      },
      async afterSave({ db }, row, _x, existing) {
        const t = await db.tyre.findFirst({ where: { id: row.tyreId } });
        if (!t) return;
        const wasReceived = existing?.status === 'RECEIVED';
        if (row.status === 'RECEIVED' && !wasReceived) {
          await db.tyre.update({ where: { id: t.id }, data: { status: 'RETREADED', retreadCount: { increment: 1 }, treadMm: row.newTreadMm ?? t.treadMm, currentVehicleId: null, currentPosition: null } });
        } else if (row.status === 'REJECTED') {
          await db.tyre.update({ where: { id: t.id }, data: { status: 'IN_STOCK', currentVehicleId: null, currentPosition: null } });
        } else if (row.status === 'SENT') {
          await db.tyre.update({ where: { id: t.id }, data: { status: 'AT_RETREAD', currentVehicleId: null, currentPosition: null, locationLevel: null, locationId: null } });
        }
        await refreshRunning(db, t.id);
      },
    });

    this.hooks.register('tyre-scraps', {
      async beforeSave({ db }, data, _x, existing) {
        if (existing) return;
        const t = await db.tyre.findFirst({ where: { id: data.tyreId } });
        if (!t) throw new BadRequestException('Tyre not found');
        if (t.status === 'SCRAPPED') throw new BadRequestException('Tyre already scrapped');
        if (t.currentVehicleId) {
          data.vehicleId ??= t.currentVehicleId;
          if (data.scrapKm == null) data.scrapKm = n((await db.vehicle.findFirst({ where: { id: t.currentVehicleId }, select: { currentOdometer: true } }))?.currentOdometer);
        }
        await closeFitment(db, t.id, 'SCRAP', data.scrapDate, data.scrapKm);
        if (data.runKm == null) data.runKm = Math.round((await runningKm(db, [t.id])).get(t.id) ?? 0);
      },
      async afterSave({ db }, row) {
        await db.tyre.update({ where: { id: row.tyreId }, data: { status: 'SCRAPPED', currentVehicleId: null, currentPosition: null, runningKm: row.runKm ?? undefined } });
      },
    });
  }
}

@Controller('tyres')
class TyresController {
  constructor(private prisma: PrismaService) {}

  /** Axle diagram: every position of the vehicle with its fitted tyre */
  @Get('vehicle/:vehicleId')
  @Can('tyres.allocation', 'view')
  async vehicle(@Ctx() ctx: RequestCtx, @Param('vehicleId') vehicleId: string) {
    const db = this.prisma.forTenant(ctx);
    const v = await db.vehicle.findFirst({ where: { id: vehicleId }, select: { id: true, regNo: true, noOfWheels: true, currentOdometer: true, vehicleType: true } });
    if (!v) throw new NotFoundException('Vehicle not found');
    const allocs = await db.tyreAllocation.findMany({ where: { vehicleId, removedAt: null }, include: { tyre: { include: { item: true, inspections: { orderBy: { inspectDate: 'desc' }, take: 1 } } } } });
    return {
      vehicle: { ...v, regNo: formatVehicleNo(v.regNo), currentOdometer: n(v.currentOdometer) },
      positions: positionsFor(v.noOfWheels).map((p) => {
        const a = allocs.find((x) => x.position === p);
        return {
          position: p,
          label: POS_LABEL[p],
          allocation: a && {
            id: a.id, allotDate: a.allotDate, fitmentKm: n(a.fitmentKm), kmRun: Math.max(Math.round(n(v.currentOdometer) - n(a.fitmentKm)), 0),
            tyre: { id: a.tyre.id, tyreUid: a.tyre.tyreUid, tyreNumber: a.tyre.tyreNumber, brand: a.tyre.item.brand, size: a.tyre.item.size, targetKm: a.tyre.targetKm, retreadCount: a.tyre.retreadCount },
            lastInspection: a.tyre.inspections[0] && { date: a.tyre.inspections[0].inspectDate, condition: a.tyre.inspections[0].condition, treadMm: n(a.tyre.inspections[0].treadMm), psi: n(a.tyre.inspections[0].pressurePsi) },
          },
        };
      }),
    };
  }

  @Post('allocations/:id/remove')
  @Can('tyres.allocation', 'edit')
  async remove(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), km: z.number().min(0).optional(), reason: z.string().min(1) }), body);
    const db = this.prisma.forTenant(ctx);
    const a = await db.tyreAllocation.findFirst({ where: { id, removedAt: null } });
    if (!a) throw new NotFoundException('Active fitment not found');
    await closeFitment(db, a.tyreId, p.reason, dateOnly(p.date)!, p.km);
    await db.tyre.update({ where: { id: a.tyreId }, data: { status: 'IN_STOCK', currentVehicleId: null, currentPosition: null } });
    await refreshRunning(db, a.tyreId);
    return { ok: true };
  }

  /** Rotation: swap tyres between positions on one vehicle (each move closes and re-opens a fitment) */
  @Post('rotate')
  @Can('tyres.allocation', 'edit')
  async rotate(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(
      z.object({ vehicleId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), km: z.number().min(0), swaps: z.array(z.object({ from: z.string(), to: z.string() })).min(1) }),
      body,
    );
    const db = this.prisma.forTenant(ctx);
    const v = await db.vehicle.findFirst({ where: { id: p.vehicleId } });
    if (!v) throw new NotFoundException('Vehicle not found');
    const valid = positionsFor(v.noOfWheels);
    const open = await db.tyreAllocation.findMany({ where: { vehicleId: p.vehicleId, removedAt: null } });
    const at = new Map(open.map((a) => [a.position as string, a]));
    const moves: { tyreId: string; to: string }[] = [];
    for (const s of p.swaps) {
      if (!valid.includes(s.from) || !valid.includes(s.to) || s.from === s.to) throw new BadRequestException(`Invalid swap ${s.from} → ${s.to}`);
      const a = at.get(s.from);
      const b = at.get(s.to);
      if (a) moves.push({ tyreId: a.tyreId, to: s.to });
      if (b) moves.push({ tyreId: b.tyreId, to: s.from });
    }
    if (!moves.length) throw new BadRequestException('No tyres at the selected positions');
    const date = dateOnly(p.date)!;
    for (const m of moves) await closeFitment(db, m.tyreId, 'ROTATION', date, p.km);
    for (const m of moves) {
      await db.tyreAllocation.create({ data: { companyId: ctx.companyId, tyreId: m.tyreId, vehicleId: p.vehicleId, position: m.to as any, allotDate: date, fitmentKm: p.km, notes: 'Rotation' } });
      await db.tyre.update({ where: { id: m.tyreId }, data: { currentPosition: m.to as any } });
    }
    return { moved: moves.length };
  }

  /** Bulk distribution of several tyres to a zone / site / route */
  @Post('distribute')
  @Can('tyres.distribution', 'add')
  async distribute(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(
      z.object({
        tyreIds: z.array(z.string()).min(1).max(500), level: z.enum(['BRANCH', 'ZONE', 'SITE', 'ROUTE']), targetId: z.string(), handoverDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        handoverBy: z.string().optional(), handoverTo: z.string().optional(), reason: z.string().optional(), notes: z.string().optional(),
      }),
      body,
    );
    const db = this.prisma.forTenant(ctx);
    if (!(await scopeName(db, p.level, p.targetId))) throw new BadRequestException('Target not found');
    const tyres = await db.tyre.findMany({ where: { id: { in: p.tyreIds } } });
    const bad = tyres.filter((t) => !['IN_STOCK', 'DISTRIBUTED', 'RETREADED'].includes(t.status));
    if (bad.length) throw new BadRequestException(`${bad.map((t) => t.tyreUid).join(', ')} cannot be distributed (in use / at retread / scrapped)`);
    const batchRef = randomUUID().slice(0, 8).toUpperCase();
    for (const t of tyres) {
      await db.tyreDistribution.create({ data: { companyId: ctx.companyId, tyreId: t.id, batchRef, level: p.level, targetId: p.targetId, handoverDate: dateOnly(p.handoverDate)!, handoverBy: p.handoverBy, handoverTo: p.handoverTo, reason: p.reason, notes: p.notes } });
      await db.tyre.update({ where: { id: t.id }, data: { status: 'DISTRIBUTED', locationLevel: p.level, locationId: p.targetId } });
    }
    return { distributed: tyres.length, batchRef };
  }

  /** Full history of one tyre (Status Maintenance) */
  @Get(':id/history')
  @Can('tyres.status', 'view')
  async history(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const t = await db.tyre.findFirst({
      where: { id },
      include: {
        item: true, vendor: { select: { name: true } },
        allocations: { orderBy: { allotDate: 'asc' }, include: { vehicle: { select: { regNo: true, currentOdometer: true } } } },
        inspections: { orderBy: { inspectDate: 'desc' } },
        retreads: { orderBy: { sentDate: 'desc' }, include: { vendor: { select: { name: true } } } },
        distributions: { orderBy: { handoverDate: 'desc' } },
        scrap: true,
      },
    });
    if (!t) throw new NotFoundException('Tyre not found');
    const km = (await runningKm(db, [t.id])).get(t.id) ?? 0;
    return {
      ...t,
      runningKm: Math.round(km),
      targetPct: t.targetKm ? Math.round((km / t.targetKm) * 100) : null,
      allocations: t.allocations.map((a) => ({ ...a, vehicle: formatVehicleNo(a.vehicle.regNo), kmRun: Math.round((a.removalKm !== null ? n(a.removalKm) : n(a.vehicle.currentOdometer)) - n(a.fitmentKm)) })),
      distributions: await Promise.all(t.distributions.map(async (d) => ({ ...d, targetName: await scopeName(db, d.level, d.targetId) }))),
    };
  }

  /** Monthly inspection grid: rows = tyres, cells = condition */
  @Get('calendar')
  @Can('tyres.calendar', 'view')
  async calendar(@Ctx() ctx: RequestCtx, @Query('month') month: string, @Query('vehicleId') vehicleId?: string) {
    const days = monthDays(month);
    const db = this.prisma.forTenant(ctx);
    const range = { gte: dateOnly(days[0].date)!, lte: dateOnly(days[days.length - 1].date)! };
    const insp = await db.tyreInspection.findMany({ where: { inspectDate: range, ...(vehicleId ? { vehicleId } : {}) }, orderBy: { inspectDate: 'asc' } });
    const tyreIds = [...new Set([...insp.map((i) => i.tyreId), ...(await db.tyre.findMany({ where: { status: 'IN_USE', ...(vehicleId ? { currentVehicleId: vehicleId } : {}) }, select: { id: true } })).map((t) => t.id)])];
    const tyres = await db.tyre.findMany({ where: { id: { in: tyreIds } }, include: { item: true }, orderBy: [{ currentVehicleId: 'asc' }, { currentPosition: 'asc' }] });
    const vehs = await db.vehicle.findMany({ where: { id: { in: tyres.map((t) => t.currentVehicleId).filter(Boolean) as string[] } }, select: { id: true, regNo: true } });
    const reg = new Map(vehs.map((v) => [v.id, formatVehicleNo(v.regNo)]));
    return {
      days,
      codes: [
        { code: 'GOOD', label: 'Good', short: 'G', color: '#b7eb8f', positive: true },
        { code: 'FAIR', label: 'Fair', short: 'F', color: '#fff1b8' },
        { code: 'POOR', label: 'Poor', short: 'P', color: '#ffd591' },
        { code: 'CRITICAL', label: 'Critical', short: 'C', color: '#ff7875', text: '#fff' },
      ],
      rows: tyres.map((t) => {
        const mine = insp.filter((i) => i.tyreId === t.id);
        const cells: Record<string, any> = {};
        for (const i of mine) cells[iso(i.inspectDate)] = { code: i.condition, treadMm: n(i.treadMm), psi: n(i.pressurePsi), cost: n(i.cost), remarks: i.remarks };
        const avg = (k: 'treadMm' | 'pressurePsi') => (mine.length ? r2(mine.reduce((s, i) => s + n(i[k]), 0) / mine.length) : null);
        return {
          id: t.id,
          name: `${t.tyreUid} · ${t.item.brand}`,
          sub: [t.currentVehicleId ? reg.get(t.currentVehicleId) : t.status, t.currentPosition].filter(Boolean).join(' · '),
          cells,
          summary: { inspections: mine.length, cost: mine.reduce((s, i) => s + n(i.cost), 0), avgTread: avg('treadMm'), avgPsi: avg('pressurePsi') },
        };
      }),
    };
  }

  @Get('dashboard')
  @Can('tyres.dashboard', 'view')
  async dashboard(@Ctx() ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const tyres = await db.tyre.findMany({ include: { item: true, vendor: { select: { name: true } }, inspections: { orderBy: { inspectDate: 'desc' }, take: 1 } } });
    const km = await runningKm(db, tyres.map((t) => t.id));
    const count = (s: string[]) => tyres.filter((t) => s.includes(t.status)).length;
    const today = todayIST();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 6 + i, 1));
      return iso(d).slice(0, 7);
    });
    const [retreads, scraps, allocs] = await Promise.all([
      db.tyreRetread.findMany({ include: { tyre: { select: { tyreUid: true } }, vendor: { select: { name: true } } }, orderBy: { sentDate: 'desc' } }),
      db.tyreScrap.findMany({ include: { tyre: { select: { tyreUid: true, price: true, targetKm: true } } }, orderBy: { scrapDate: 'desc' } }),
      db.tyreAllocation.findMany({ where: { removedAt: null }, select: { position: true, vehicleId: true, tyreId: true } }),
    ]);
    const trend = months.map((m) => ({
      month: m,
      purchased: tyres.filter((t) => iso(t.purchaseDate).startsWith(m)).length,
      retreaded: retreads.filter((r) => r.receivedDate && iso(r.receivedDate).startsWith(m)).length,
      scrapped: scraps.filter((s) => iso(s.scrapDate).startsWith(m)).length,
      purchaseCost: Math.round(tyres.filter((t) => iso(t.purchaseDate).startsWith(m)).reduce((s, t) => s + n(t.price), 0)),
      retreadCost: Math.round(retreads.filter((r) => iso(r.sentDate).startsWith(m)).reduce((s, r) => s + n(r.cost), 0)),
    }));
    const active = tyres.filter((t) => t.status === 'IN_USE');
    const condition: Record<string, number> = { GOOD: 0, FAIR: 0, POOR: 0, CRITICAL: 0, 'Not inspected': 0 };
    active.forEach((t) => (condition[t.inspections[0]?.condition ?? 'Not inspected']++));
    const byVeh = new Map<string, { cost: number; km: number; tyres: number }>();
    for (const a of allocs) {
      const t = tyres.find((x) => x.id === a.tyreId);
      if (!t) continue;
      const v = byVeh.get(a.vehicleId) ?? { cost: 0, km: 0, tyres: 0 };
      v.cost += n(t.price);
      v.km += km.get(t.id) ?? 0;
      v.tyres++;
      byVeh.set(a.vehicleId, v);
    }
    const vehs = await db.vehicle.findMany({ where: { id: { in: [...byVeh.keys()] } }, select: { id: true, regNo: true } });
    const top5 = [...byVeh.entries()]
      .map(([id, v]) => ({ vehicle: formatVehicleNo(vehs.find((x) => x.id === id)?.regNo), tyres: v.tyres, cost: Math.round(v.cost), km: Math.round(v.km), costPerKm: v.km ? r2(v.cost / v.km) : null }))
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 5);
    const stockBySize: Record<string, number> = {};
    tyres.filter((t) => ['IN_STOCK', 'DISTRIBUTED', 'RETREADED'].includes(t.status)).forEach((t) => (stockBySize[t.item.size] = (stockBySize[t.item.size] ?? 0) + 1));
    const vendors: Record<string, { vendor: string; invoices: Set<string>; total: number; paid: number }> = {};
    tyres.forEach((t) => {
      const k = t.vendor?.name ?? '—';
      vendors[k] ??= { vendor: k, invoices: new Set(), total: 0, paid: 0 };
      if (t.invoiceNo) vendors[k].invoices.add(t.invoiceNo);
      vendors[k].total += n(t.price);
      vendors[k].paid += n(t.paidAmount);
    });
    return {
      kpis: { total: tyres.filter((t) => t.status !== 'SCRAPPED').length, inUse: count(['IN_USE']), inStock: count(['IN_STOCK', 'DISTRIBUTED', 'RETREADED']), atRetread: count(['AT_RETREAD']), retreaded: tyres.filter((t) => t.retreadCount > 0).length, scrapped: count(['SCRAPPED']) },
      trend,
      condition: Object.entries(condition).map(([name, value]) => ({ name, value })),
      costPerKm: {
        avg: (() => {
          const used = tyres.filter((t) => (km.get(t.id) ?? 0) > 1000);
          const c = used.reduce((s, t) => s + n(t.price), 0);
          const k = used.reduce((s, t) => s + (km.get(t.id) ?? 0), 0);
          return k ? r2(c / k) : null;
        })(),
        scrapped: scraps.slice(0, 10).map((s) => ({ tyre: s.tyre.tyreUid, runKm: n(s.runKm), targetKm: s.tyre.targetKm, costPerKm: n(s.runKm) ? r2(n(s.tyre.price) / n(s.runKm)) : null, achievedPct: s.tyre.targetKm ? Math.round((n(s.runKm) / s.tyre.targetKm) * 100) : null })),
      },
      top5,
      byPosition: positionsFor(6).map((p) => ({ position: POS_LABEL[p], count: allocs.filter((a) => a.position === p).length })),
      stockBySize: Object.entries(stockBySize).map(([size, count]) => ({ size, count })),
      recentRetreads: retreads.slice(0, 5).map((r) => ({ id: r.id, tyre: r.tyre.tyreUid, vendor: r.vendor?.name, sentDate: r.sentDate, status: r.status, cost: n(r.cost) })),
      recentScraps: scraps.slice(0, 5).map((s) => ({ id: s.id, tyre: s.tyre.tyreUid, scrapDate: s.scrapDate, runKm: n(s.runKm), scrapValue: n(s.scrapValue) })),
      vendors: Object.values(vendors).map((v) => ({ vendor: v.vendor, invoices: v.invoices.size, total: Math.round(v.total), paid: Math.round(v.paid), pending: Math.round(v.total - v.paid) })),
    };
  }
}

@Module({ controllers: [TyresController], providers: [TyreHooks] })
export class TyresModule {}
