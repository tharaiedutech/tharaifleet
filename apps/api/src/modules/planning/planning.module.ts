import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { formatVehicleNo, todayIST } from '@tharai/shared';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { rag, vehicleActuals } from './actuals';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

/** Editable budget inputs (everything else is calculated) */
export const BUDGET_INPUTS = [
  'freezeKm', 'operatingDays', 'billingKm', 'limitKm', 'rent', 'extraHrsAmount', 'fuelRevision', 'tollAmount', 'targetMarginPct', 'mileageKmpl', 'fuelRate',
  'maintenanceCost', 'tyreCost', 'driverSalary', 'helperSalary', 'emiAmount', 'insuranceMonthly', 'taxPermitMonthly', 'overheads',
] as const;

/** Budget maths for one row (extra.extraKmRate holds the contract's extra-KM rate) */
export function recalcRow(r: any) {
  const extraKmRate = n(r.extra?.extraKmRate);
  const extraKm = Math.max(n(r.billingKm) - n(r.limitKm), 0);
  const extraKmAmount = r2(extraKm * extraKmRate);
  const totalRevenue = r2(n(r.rent) + extraKmAmount + n(r.extraHrsAmount) + n(r.fuelRevision) + n(r.tollAmount));
  const fuelCost = n(r.mileageKmpl) ? r2((n(r.billingKm) / n(r.mileageKmpl)) * n(r.fuelRate)) : 0;
  const totalCost = r2(fuelCost + n(r.maintenanceCost) + n(r.tyreCost) + n(r.driverSalary) + n(r.helperSalary) + n(r.emiAmount) + n(r.insuranceMonthly) + n(r.taxPermitMonthly) + n(r.overheads));
  const budgetProfit = r2(totalRevenue - totalCost);
  return { extraKm, extraKmAmount, totalRevenue, fuelCost, totalCost, budgetProfit, budgetMarginPct: totalRevenue ? r2((budgetProfit / totalRevenue) * 100) : null };
}

@Injectable()
class PlanningHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private prisma: PrismaService,
  ) {}
  onModuleInit() {
    const prisma = this.prisma;
    this.hooks.register('contracts', {
      include: { vehicles: { select: { vehicleId: true } }, routes: { select: { routeId: true } } },
      async beforeSave({ ctx }, data, extras, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (m.validTo && new Date(m.validTo) < new Date(m.validFrom)) throw new BadRequestException({ message: 'Valid To is before Valid From', errors: { validTo: 'Must be after Valid From' } });
        if (m.validTo && new Date(m.validTo).toISOString().slice(0, 10) < todayIST() && m.status === 'ACTIVE') data.status = 'EXPIRED';
        if (extras.vehicleIds?.length && (data.status ?? m.status) === 'ACTIVE') {
          // a vehicle can be on only one active contract (income would double-count)
          const clash = await prisma.contractVehicle.findFirst({
            where: { vehicleId: { in: extras.vehicleIds }, ...(existing ? { contractId: { not: existing.id } } : {}), contract: { companyId: ctx.companyId, deletedAt: null, status: 'ACTIVE' } },
            include: { contract: { select: { contractNo: true } }, vehicle: { select: { regNo: true } } },
          });
          if (clash) throw new BadRequestException({ message: `${formatVehicleNo(clash.vehicle.regNo)} is already on active contract ${clash.contract.contractNo}`, errors: { vehicleIds: 'Vehicle on another active contract' } });
        }
      },
      async afterSave(_h, row, extras) {
        if (extras.vehicleIds) {
          await prisma.contractVehicle.deleteMany({ where: { contractId: row.id } });
          if (extras.vehicleIds.length) await prisma.contractVehicle.createMany({ data: (extras.vehicleIds as string[]).map((vehicleId) => ({ contractId: row.id, vehicleId })) });
        }
        if (extras.routeIds) {
          await prisma.contractRoute.deleteMany({ where: { contractId: row.id } });
          if (extras.routeIds.length) await prisma.contractRoute.createMany({ data: (extras.routeIds as string[]).map((routeId) => ({ contractId: row.id, routeId })) });
        }
      },
      decorate(rows) {
        for (const r of rows) {
          r.vehicleIds = (r.vehicles ?? []).map((v: any) => v.vehicleId);
          r.routeIds = (r.routes ?? []).map((v: any) => v.routeId);
          r.vehiclesCount = r.vehicleIds.length;
          r.routesCount = r.routeIds.length;
          delete r.vehicles;
          delete r.routes;
        }
      },
    });
    this.hooks.register('budget-plans', {
      beforeSave(_h, data, _x, existing) {
        if (!existing) data.status ??= 'DRAFT';
      },
    });
  }
}

@Controller()
class PlanningController {
  constructor(private prisma: PrismaService) {}

  @Get('contracts/summary')
  @Can('contracts', 'view')
  async contractSummary(@Ctx() ctx: RequestCtx) {
    const active = { contract: { companyId: ctx.companyId, deletedAt: null, status: 'ACTIVE' as const } };
    const [veh, routes] = await Promise.all([this.prisma.contractVehicle.findMany({ where: active, select: { vehicleId: true } }), this.prisma.contractRoute.findMany({ where: active, select: { routeId: true } })]);
    return { vehiclesAssigned: new Set(veh.map((v) => v.vehicleId)).size, routes: new Set(routes.map((r) => r.routeId)).size };
  }

  // ───────────── Budget matrix ─────────────

  private async plan(ctx: RequestCtx, id: string) {
    const p = await this.prisma.forTenant(ctx).budgetPlan.findFirst({ where: { id } });
    if (!p) throw new NotFoundException('Budget plan not found');
    return p;
  }
  private period(p: { month: number; year: number }) {
    const from = `${p.year}-${String(p.month).padStart(2, '0')}-01`;
    const end = new Date(Date.UTC(p.year, p.month, 0)).toISOString().slice(0, 10);
    const t = todayIST();
    return { from, to: end < t ? end : t < from ? from : t, full: end };
  }

  private async rows(ctx: RequestCtx, planId: string) {
    const rows = await this.prisma.budgetRow.findMany({
      where: { planId },
      include: { site: { select: { name: true, zone: { select: { id: true, name: true, branchId: true, targetMarginPct: true } } } }, route: { select: { code: true, name: true } }, vehicle: { select: { regNo: true, vehicleType: true, seatCapacity: true } } },
      orderBy: [{ siteId: 'asc' }, { routeId: 'asc' }],
    });
    return rows.map((r) => {
      const o: any = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v !== null && typeof v === 'object' && 'toNumber' in (v as any) ? Number(v) : v]));
      o.site = r.site?.name;
      o.zone = r.site?.zone?.name;
      o.zoneId = r.site?.zone?.id;
      o.routeLabel = r.route ? `${r.route.code} · ${r.route.name}` : '';
      o.vehicleNo = r.vehicle ? formatVehicleNo(r.vehicle.regNo) : '';
      o.vehicleType = r.vehicle?.vehicleType;
      o.seats = r.vehicle?.seatCapacity;
      o.extraKmRate = n((r.extra as any)?.extraKmRate);
      o.actualMarginPct = r.actualRevenue !== null && n(r.actualRevenue) ? r2((n(r.actualProfit) / n(r.actualRevenue)) * 100) : null;
      delete o.route;
      delete o.vehicle;
      return o;
    });
  }

  @Get('budget/plans/:id/rows')
  @Can('budget.matrix', 'view')
  async getRows(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const p = await this.plan(ctx, id);
    return { plan: p, rows: await this.rows(ctx, id) };
  }

  /** Save Plan: update editable inputs, recalculate outputs */
  @Put('budget/plans/:id/rows')
  @Can('budget.matrix', 'edit')
  async saveRows(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = await this.plan(ctx, id);
    if (p.status === 'FINAL') throw new BadRequestException('Plan is final — set it back to Draft to edit');
    const { rows } = parseBody(z.object({ rows: z.array(z.record(z.any())).max(2000) }), body);
    for (const r of rows) {
      const ex = await this.prisma.budgetRow.findFirst({ where: { id: String(r.id), planId: id } });
      if (!ex) continue;
      const data: any = {};
      for (const k of BUDGET_INPUTS) if (k in r) data[k] = r[k] === '' || r[k] === null ? null : Number(r[k]);
      const extra = { ...((ex.extra as any) ?? {}), ...(r.extraKmRate !== undefined ? { extraKmRate: Number(r.extraKmRate) || 0 } : {}) };
      await this.prisma.budgetRow.update({ where: { id: ex.id }, data: { ...data, extra, ...recalcRow({ ...ex, ...data, extra }) } });
    }
    return this.getRows(ctx, id);
  }

  @Post('budget/plans/:id/recalculate')
  @Can('budget.matrix', 'edit')
  async recalc(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    await this.plan(ctx, id);
    const rows = await this.prisma.budgetRow.findMany({ where: { planId: id } });
    for (const r of rows) await this.prisma.budgetRow.update({ where: { id: r.id }, data: recalcRow(r) });
    return { recalculated: rows.length };
  }

  /** Create one row per active route (with its vehicle), pre-filled from contracts, fuel, maintenance, loans and salaries */
  @Post('budget/plans/:id/generate')
  @Can('budget.matrix', 'edit')
  async generate(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const p = await this.plan(ctx, id);
    const db = this.prisma.forTenant(ctx);
    const existing = new Set((await this.prisma.budgetRow.findMany({ where: { planId: id }, select: { routeId: true } })).map((r) => r.routeId));
    const routes = await db.route.findMany({
      where: { isActive: true, defaultVehicleId: { not: null }, ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) },
      include: { site: { include: { zone: true } }, defaultVehicle: { include: { loans: { where: { status: 'ACTIVE', deletedAt: null } } } }, defaultDriver: { select: { salary: true } } },
    });
    const daysInMonth = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
    let sundays = 0;
    for (let d = 1; d <= daysInMonth; d++) if (new Date(Date.UTC(p.year, p.month - 1, d)).getUTCDay() === 0) sundays++;
    const opDays = daysInMonth - sundays;
    const since = new Date(Date.now() - 90 * 86400000);
    const [fuelAgg, maint, cvs] = await Promise.all([
      db.fuelEntry.aggregate({ where: { entryDate: { gte: since } }, _sum: { qty: true, cost: true } }),
      db.maintenanceBill.groupBy({ by: ['vehicleId'], where: { entryDate: { gte: since } }, _sum: { total: true } }),
      this.prisma.contractVehicle.findMany({ where: { contract: { companyId: ctx.companyId, deletedAt: null, status: 'ACTIVE' } }, include: { contract: { include: { vehicles: true } } } }),
    ]);
    const fuelRate = n(fuelAgg._sum.qty) ? r2(n(fuelAgg._sum.cost) / n(fuelAgg._sum.qty)) : 90;
    let created = 0;
    for (const r of routes) {
      if (existing.has(r.id)) continue;
      const v = r.defaultVehicle!;
      const cv = cvs.find((c) => c.vehicleId === v.id);
      const share = Math.max(cv?.contract.vehicles.length ?? 1, 1);
      const row: any = {
        planId: id, siteId: r.siteId, routeId: r.id, vehicleId: v.id,
        freezeKm: n(r.freezeKm), operatingDays: opDays, billingKm: Math.round(n(r.freezeKm) * 2 * opDays), limitKm: cv ? Math.round(n(cv.contract.kmLimit) / share) : null,
        rent: cv ? r2(cv.monthlyRent !== null ? n(cv.monthlyRent) : n(cv.contract.baseMonthlyRent) / share) : 0, extraHrsAmount: 0, fuelRevision: 0, tollAmount: 0,
        targetMarginPct: n(r.site.zone?.targetMarginPct) || 10, mileageKmpl: n(v.targetMileage) || 4.5, fuelRate,
        maintenanceCost: r2(n(maint.find((m) => m.vehicleId === v.id)?._sum.total) / 3) || 4000, tyreCost: v.vehicleType === 'Bus' ? 3500 : 1500,
        driverSalary: n(r.defaultDriver?.salary) || 20000, helperSalary: 0, emiAmount: r2(v.loans.reduce((s, l) => s + n(l.emiAmount), 0)),
        insuranceMonthly: v.vehicleType === 'Bus' ? 6500 : 3500, taxPermitMonthly: v.vehicleType === 'Bus' ? 5500 : 2500, overheads: 3000,
        extra: { extraKmRate: n(cv?.contract.extraKmRate) },
      };
      Object.assign(row, recalcRow(row));
      await this.prisma.budgetRow.create({ data: row });
      created++;
    }
    return { created, skipped: existing.size };
  }

  /** Sync from live data: actual KM, revenue, cost, profit and RAG for the plan month (to date) */
  @Post('budget/plans/:id/sync')
  @Can('budget.matrix', 'edit')
  async sync(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const p = await this.plan(ctx, id);
    const per = this.period(p);
    const rows = await this.prisma.budgetRow.findMany({ where: { planId: id, vehicleId: { not: null } } });
    const act = await vehicleActuals(this.prisma, ctx.companyId, rows.map((r) => r.vehicleId!), per.from, per.to);
    for (const r of rows) {
      const a = act.get(r.vehicleId!)!;
      await this.prisma.budgetRow.update({
        where: { id: r.id },
        data: { actualKm: a.km, actualRevenue: a.revenue, actualCost: a.cost, actualProfit: a.profit, rag: rag(a.revenue ? (a.profit / a.revenue) * 100 : null, n(r.targetMarginPct)), syncedAt: new Date() },
      });
    }
    return { synced: rows.length, period: per };
  }

  @Get('budget/plans/:id/export')
  @Can('budget.matrix', 'export')
  async export(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Res() res: Response) {
    const p = await this.plan(ctx, id);
    const rows = await this.rows(ctx, id);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Budget');
    const cols = ['id', 'site', 'routeLabel', 'vehicleNo', ...BUDGET_INPUTS, 'extraKmRate', 'extraKm', 'extraKmAmount', 'totalRevenue', 'fuelCost', 'totalCost', 'budgetProfit', 'budgetMarginPct', 'actualKm', 'actualRevenue', 'actualCost', 'actualProfit', 'rag'];
    ws.columns = cols.map((c) => ({ header: c, key: c, width: c === 'id' ? 28 : 14 }));
    rows.forEach((r) => ws.addRow(r));
    ws.getRow(1).font = { bold: true };
    ws.getColumn(1).hidden = false;
    const note = wb.addWorksheet('Read me');
    note.addRow(['Edit only the input columns (freezeKm … overheads, extraKmRate) and upload this file back with Import. Keep the id column.']);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="budget-${p.year}-${p.month}.xlsx"`);
    res.send(Buffer.from(await wb.xlsx.writeBuffer()));
  }

  @Post('budget/plans/:id/import')
  @Can('budget.matrix', 'edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async import(@Ctx() ctx: RequestCtx, @Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach the exported budget file');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.buffer as any).catch(() => {
      throw new BadRequestException('Could not read the file');
    });
    const ws = wb.worksheets[0];
    const head: string[] = [];
    ws.getRow(1).eachCell((c, i) => (head[i] = String(c.value ?? '')));
    const rows: Record<string, any>[] = [];
    ws.eachRow((row, i) => {
      if (i === 1) return;
      const o: Record<string, any> = {};
      head.forEach((h, j) => h && (BUDGET_INPUTS.includes(h as any) || h === 'id' || h === 'extraKmRate') && (o[h] = row.getCell(j).value));
      if (o.id) rows.push(o);
    });
    await this.saveRows(ctx, id, { rows });
    return { updated: rows.length };
  }

  /** Budget vs Actual rolled up by level, with RAG */
  @Get('budget/comparison')
  @Can('budget.comparison', 'view')
  async comparison(@Ctx() ctx: RequestCtx, @Query('planId') planId: string, @Query('level') level = 'zone', @Query('rolling') rolling?: string) {
    const p = await this.plan(ctx, planId);
    let rows = await this.rows(ctx, planId);
    let months = 1;
    if (rolling === '3') {
      // 3-month rolling: actuals for the last 3 months against 3 × the monthly budget
      months = 3;
      const to = this.period(p).to;
      const from = new Date(Date.UTC(p.year, p.month - 3, 1)).toISOString().slice(0, 10);
      const act = await vehicleActuals(this.prisma, ctx.companyId, rows.filter((r) => r.vehicleId).map((r) => r.vehicleId), from, to);
      rows = rows.map((r) => {
        const a = r.vehicleId ? act.get(r.vehicleId) : undefined;
        return a ? { ...r, actualKm: a.km, actualRevenue: a.revenue, actualCost: a.cost, actualProfit: a.profit } : r;
      });
    }
    const branches = new Map((await this.prisma.forTenant(ctx).branch.findMany({ select: { id: true, name: true } })).map((b) => [b.id, b.name]));
    const zoneBranch = new Map((await this.prisma.forTenant(ctx).zone.findMany({ select: { id: true, branchId: true } })).map((z) => [z.id, z.branchId]));
    const keyOf = (r: any) =>
      level === 'vehicle' ? r.vehicleNo || '—' : level === 'route' ? r.routeLabel || '—' : level === 'site' ? r.site || '—' : level === 'branch' ? branches.get(zoneBranch.get(r.zoneId) ?? '') ?? '—' : r.zone || '—';
    const m = new Map<string, any>();
    for (const r of rows) {
      const k = keyOf(r);
      const g = m.get(k) ?? { name: k, budgetRevenue: 0, budgetCost: 0, budgetProfit: 0, actualRevenue: 0, actualCost: 0, actualProfit: 0, actualKm: 0, targetSum: 0, units: 0 };
      g.budgetRevenue += n(r.totalRevenue) * months;
      g.budgetCost += n(r.totalCost) * months;
      g.budgetProfit += n(r.budgetProfit) * months;
      g.actualRevenue += n(r.actualRevenue);
      g.actualCost += n(r.actualCost);
      g.actualProfit += n(r.actualProfit);
      g.actualKm += n(r.actualKm);
      g.targetSum += n(r.targetMarginPct);
      g.units++;
      m.set(k, g);
    }
    // the current month is partial — compare actuals with the budget pro-rated to date
    const per = this.period(p);
    const elapsed = months === 1 ? Math.min((Date.parse(per.to) - Date.parse(per.from)) / 86400000 + 1, new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()) / new Date(Date.UTC(p.year, p.month, 0)).getUTCDate() : 1;
    return {
      plan: p,
      level,
      prorate: Math.round(elapsed * 1000) / 1000,
      rows: [...m.values()].map((g) => {
        const target = g.units ? g.targetSum / g.units : 10;
        const bRev = g.budgetRevenue * elapsed;
        const bCost = g.budgetCost * elapsed;
        const margin = pct(g.actualProfit, g.actualRevenue);
        return {
          name: g.name, units: g.units, budgetRevenue: Math.round(bRev), actualRevenue: Math.round(g.actualRevenue), revenueVariance: Math.round(g.actualRevenue - bRev),
          budgetCost: Math.round(bCost), actualCost: Math.round(g.actualCost), costVariance: Math.round(bCost - g.actualCost),
          budgetProfit: Math.round(bRev - bCost), actualProfit: Math.round(g.actualProfit), profitVariance: Math.round(g.actualProfit - (bRev - bCost)),
          targetMarginPct: Math.round(target * 10) / 10, realisedMarginPct: margin, costPerKm: g.actualKm ? r2(g.actualCost / g.actualKm) : null, rag: rag(margin, target),
        };
      }).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Loss-making units, leakage and zone rollups */
  @Get('budget/analytics')
  @Can('budget.analytics', 'view')
  async analytics(@Ctx() ctx: RequestCtx, @Query('planId') planId: string) {
    const p = await this.plan(ctx, planId);
    const per = this.period(p);
    const rows = await this.rows(ctx, planId);
    const elapsedDays = (Date.parse(per.to) - Date.parse(per.from)) / 86400000 + 1;
    const f = elapsedDays / new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
    const act = await vehicleActuals(this.prisma, ctx.companyId, rows.filter((r) => r.vehicleId).map((r) => r.vehicleId), per.from, per.to);
    const units = rows.map((r) => {
      const a = r.vehicleId ? act.get(r.vehicleId) : undefined;
      const budgetFuel = n(r.fuelCost) * f;
      return {
        id: r.id, zone: r.zone, site: r.site, route: r.routeLabel, vehicle: r.vehicleNo,
        actualRevenue: a?.revenue ?? 0, actualCost: a?.cost ?? 0, actualProfit: a?.profit ?? 0, budgetProfit: Math.round(n(r.budgetProfit) * f),
        fuelLeakage: Math.round(Math.max((a?.fuel ?? 0) - budgetFuel, 0)), unbilledKm: Math.max((a?.odoKm ?? 0) - (a?.km ?? 0), 0), kmShortfall: Math.round(Math.max(n(r.billingKm) * f - (a?.km ?? 0), 0)),
        maintenanceOver: Math.round(Math.max((a?.maintenance ?? 0) - n(r.maintenanceCost) * f, 0)),
      };
    });
    const zones = new Map<string, any>();
    units.forEach((u) => {
      const z = zones.get(u.zone ?? '—') ?? { zone: u.zone ?? '—', units: 0, revenue: 0, cost: 0, profit: 0, budgetProfit: 0, lossUnits: 0, fuelLeakage: 0 };
      z.units++;
      z.revenue += u.actualRevenue;
      z.cost += u.actualCost;
      z.profit += u.actualProfit;
      z.budgetProfit += u.budgetProfit;
      z.fuelLeakage += u.fuelLeakage;
      if (u.actualProfit < 0) z.lossUnits++;
      zones.set(u.zone ?? '—', z);
    });
    return {
      period: per,
      lossMaking: units.filter((u) => u.actualProfit < 0).sort((a, b) => a.actualProfit - b.actualProfit),
      leakage: {
        fuel: units.filter((u) => u.fuelLeakage > 0).sort((a, b) => b.fuelLeakage - a.fuelLeakage).slice(0, 10),
        km: units.filter((u) => u.unbilledKm > 0 || u.kmShortfall > 0).sort((a, b) => b.unbilledKm + b.kmShortfall - (a.unbilledKm + a.kmShortfall)).slice(0, 10),
        maintenance: units.filter((u) => u.maintenanceOver > 0).sort((a, b) => b.maintenanceOver - a.maintenanceOver).slice(0, 10),
        totals: { fuel: units.reduce((s, u) => s + u.fuelLeakage, 0), unbilledKm: units.reduce((s, u) => s + u.unbilledKm, 0), maintenance: units.reduce((s, u) => s + u.maintenanceOver, 0) },
      },
      zones: [...zones.values()].map((z) => ({ ...z, revenue: Math.round(z.revenue), cost: Math.round(z.cost), profit: Math.round(z.profit), marginPct: pct(z.profit, z.revenue) })),
    };
  }

  // ───────────── Zone analytics ─────────────

  @Get('zones/analytics')
  @Can('zones.analytics', 'view')
  async zoneAnalytics(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), branchId: z.string().optional(), zoneId: z.string().optional(), siteId: z.string().optional(), routeId: z.string().optional() }), q);
    const db = this.prisma.forTenant(ctx);
    const [branches, zones, sites, routes, vehicles, drivers] = await Promise.all([
      db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
      db.zone.findMany({ select: { id: true, name: true, code: true, branchId: true, targetMarginPct: true } }),
      db.site.findMany({ where: ctx.allSites ? {} : { id: { in: ctx.siteIds } }, select: { id: true, name: true, zoneId: true } }),
      db.route.findMany({ where: { isActive: true }, select: { id: true, name: true, code: true, siteId: true, defaultVehicleId: true } }),
      db.vehicle.findMany({ where: { isActive: true }, select: { id: true, regNo: true, siteId: true, routeId: true } }),
      db.driver.findMany({ where: { isActive: true }, select: { id: true, siteId: true } }),
    ]);
    const inScope = (s: { id: string; zoneId: string | null }) => {
      const zn = zones.find((x) => x.id === s.zoneId);
      return (!p.siteId || s.id === p.siteId) && (!p.zoneId || s.zoneId === p.zoneId) && (!p.branchId || zn?.branchId === p.branchId);
    };
    const scopedSites = sites.filter(inScope);
    const siteIds = new Set(scopedSites.map((s) => s.id));
    const scopedVehicles = vehicles.filter((v) => v.siteId && siteIds.has(v.siteId) && (!p.routeId || v.routeId === p.routeId));
    const act = await vehicleActuals(this.prisma, ctx.companyId, scopedVehicles.map((v) => v.id), p.from, p.to);
    // budget for the range: months overlapping the range × monthly budget cost of rows in scope
    const months: { month: number; year: number }[] = [];
    for (let d = new Date(p.from.slice(0, 7) + '-01T00:00:00Z'); d <= new Date(p.to + 'T00:00:00Z'); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push({ month: d.getUTCMonth() + 1, year: d.getUTCFullYear() });
    const plans = await db.budgetPlan.findMany({ where: { OR: months } });
    const brows = await this.prisma.budgetRow.findMany({ where: { planId: { in: plans.map((x) => x.id) }, vehicleId: { in: scopedVehicles.map((v) => v.id) } }, select: { vehicleId: true, totalCost: true, totalRevenue: true } });
    const zoneRows = zones
      .filter((zn) => scopedSites.some((s) => s.zoneId === zn.id))
      .map((zn) => {
        const zSites = scopedSites.filter((s) => s.zoneId === zn.id);
        const zSiteIds = new Set(zSites.map((s) => s.id));
        const zVeh = scopedVehicles.filter((v) => zSiteIds.has(v.siteId!));
        const sum = (k: 'revenue' | 'cost' | 'profit' | 'fuel' | 'tyre' | 'maintenance' | 'other' | 'km' | 'trips') => zVeh.reduce((s, v) => s + n(act.get(v.id)?.[k]), 0);
        const budget = brows.filter((b) => zVeh.some((v) => v.id === b.vehicleId)).reduce((s, b) => s + n(b.totalCost), 0);
        const income = sum('revenue');
        const expenses = sum('cost');
        return {
          zoneId: zn.id, zone: zn.name, code: zn.code, branch: branches.find((b) => b.id === zn.branchId)?.name ?? '—', branches: zn.branchId ? 1 : 0, sites: zSites.length,
          routes: routes.filter((r) => zSiteIds.has(r.siteId)).length, vehicles: zVeh.length, drivers: drivers.filter((d) => d.siteId && zSiteIds.has(d.siteId)).length,
          budget: Math.round(budget), income: Math.round(income), expenses: Math.round(expenses), budgetUtilPct: pct(expenses, budget), netProfit: Math.round(income - expenses), profitPct: pct(income - expenses, income),
          targetMarginPct: n(zn.targetMarginPct) || null, fuel: Math.round(sum('fuel')), tyre: Math.round(sum('tyre')), maintenance: Math.round(sum('maintenance')), other: Math.round(sum('other')), km: Math.round(sum('km')), trips: sum('trips'),
        };
      });
    const drill = scopedVehicles.map((v) => {
      const a = act.get(v.id)!;
      return { vehicleId: v.id, vehicle: formatVehicleNo(v.regNo), site: sites.find((s) => s.id === v.siteId)?.name, ...a };
    });
    return {
      tree: branches.map((b) => ({
        key: `b:${b.id}`, title: b.name, level: 'branch',
        children: zones.filter((zn) => zn.branchId === b.id).map((zn) => ({
          key: `z:${zn.id}`, title: zn.name, level: 'zone',
          children: sites.filter((s) => s.zoneId === zn.id).map((s) => ({
            key: `s:${s.id}`, title: s.name, level: 'site',
            children: routes.filter((r) => r.siteId === s.id).map((r) => ({ key: `r:${r.id}`, title: `${r.code} · ${r.name}`, level: 'route', isLeaf: true })),
          })),
        })),
      })),
      zones: zoneRows,
      totals: zoneRows.reduce((t: any, z) => {
        for (const k of ['budget', 'income', 'expenses', 'netProfit', 'vehicles', 'drivers', 'sites', 'routes']) t[k] = (t[k] ?? 0) + (z as any)[k];
        return t;
      }, {}),
      drill,
    };
  }
}

@Module({ controllers: [PlanningController], providers: [PlanningHooks] })
export class PlanningModule {}

export { dateOnly };
