import { BadRequestException, Controller, Get, Injectable, Module, OnModuleInit } from '@nestjs/common';
import { formatVehicleNo, todayIST } from '@tharai/shared';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly } from '../../common/serialize';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const SERVICE_EVERY_DAYS = 90;
const addMonths = (d: Date, m: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, d.getUTCDate() - 1));

export function warrantyStatus(end: Date | string | null | undefined, today = todayIST()) {
  if (!end) return '—';
  const e = typeof end === 'string' ? end.slice(0, 10) : iso(end);
  if (e < today) return 'Expired';
  return Date.parse(e) - Date.parse(today) <= 60 * 86400000 ? 'Expiring' : 'In warranty';
}

@Injectable()
class BatteryHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}

  onModuleInit() {
    this.hooks.register('batteries', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        data.total = r2(n(m.cost) + n(m.gstAmount));
        if (!m.warrantyEnd && m.warrantyStart) data.warrantyEnd = addMonths(new Date(m.warrantyStart), n(m.warrantyMonths));
        if (m.warrantyEnd && m.warrantyStart && new Date(data.warrantyEnd ?? m.warrantyEnd) < new Date(m.warrantyStart)) {
          throw new BadRequestException({ message: 'Warranty end is before start', errors: { warrantyEnd: 'Must be after start' } });
        }
        if (!['REPLACED', 'SCRAPPED', 'UNDER_SERVICE'].includes(m.status)) data.status = m.vehicleId ? 'INSTALLED' : 'IN_STOCK';
        if (m.vehicleId) {
          // buses run 2 × 12 V batteries; more than that on one vehicle is almost certainly a mistake
          const fitted = await db.battery.count({ where: { vehicleId: m.vehicleId, status: 'INSTALLED', isActive: true, ...(existing ? { id: { not: existing.id } } : {}) } });
          if (fitted >= 2) throw new BadRequestException({ message: 'This vehicle already has 2 installed batteries — replace one first', errors: { vehicleId: 'Already has 2 batteries' } });
          if (!m.installationDate) data.installationDate = m.purchaseDate;
          if (!m.siteId) {
            const v = await db.vehicle.findFirst({ where: { id: m.vehicleId }, select: { siteId: true } });
            if (v?.siteId) data.siteId = v.siteId;
          }
        }
        if (!existing && !m.nextServiceDue) data.nextServiceDue = new Date(new Date(m.installationDate ?? data.installationDate ?? m.purchaseDate).getTime() + SERVICE_EVERY_DAYS * 86400000);
        data.paymentStatus ??= m.paymentStatus ?? 'UNPAID';
      },
      decorate(rows) {
        const today = todayIST();
        for (const r of rows) r.warrantyStatus = warrantyStatus(r.warrantyEnd, today);
      },
      async onActiveChange({ db }, b, active) {
        if (!active) await db.battery.update({ where: { id: b.id }, data: { status: 'SCRAPPED', vehicleId: null } });
      },
    });

    this.hooks.register('battery-services', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const b = await db.battery.findFirst({ where: { id: m.batteryId } });
        if (!b) throw new BadRequestException('Battery not found');
        if (!m.vehicleId && b.vehicleId) data.vehicleId = b.vehicleId;
      },
      async afterSave({ db }, row) {
        const b = await db.battery.findFirst({ where: { id: row.batteryId } });
        if (!b) return;
        if (row.type === 'REPLACEMENT') {
          await db.battery.update({ where: { id: b.id }, data: { status: 'REPLACED', isActive: false, inactiveDate: row.serviceDate, vehicleId: null } });
          return;
        }
        if (!b.lastServiceDate || b.lastServiceDate < row.serviceDate) {
          await db.battery.update({ where: { id: b.id }, data: { lastServiceDate: row.serviceDate, nextServiceDue: new Date(row.serviceDate.getTime() + SERVICE_EVERY_DAYS * 86400000) } });
        }
      },
    });
  }
}

@Controller('battery')
class BatteryController {
  constructor(private prisma: PrismaService) {}

  @Get('dashboard')
  @Can('battery.dashboard', 'view')
  async dashboard(@Ctx() ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const today = todayIST();
    const scope = ctx.allSites ? {} : { OR: [{ siteId: { in: ctx.siteIds } }, { siteId: null }] };
    const [all, services] = await Promise.all([
      db.battery.findMany({ where: scope, include: { vehicle: { select: { regNo: true } }, vendor: { select: { name: true } } }, orderBy: { purchaseDate: 'desc' } }),
      db.batteryService.findMany({ where: { serviceDate: { gte: dateOnly(new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10))! } }, orderBy: { serviceDate: 'asc' } }),
    ]);
    const active = all.filter((b) => b.isActive);
    const by = (k: string) => active.filter((b) => b.status === k).length;
    const wStatus = (b: (typeof all)[number]) => warrantyStatus(b.warrantyEnd, today);
    const ageMonths = (b: (typeof all)[number]) => (Date.parse(today) - (b.installationDate ?? b.purchaseDate).getTime()) / (30.44 * 86400000);
    const brands: Record<string, { brand: string; count: number; cost: number }> = {};
    all.forEach((b) => {
      brands[b.brand] ??= { brand: b.brand, count: 0, cost: 0 };
      brands[b.brand].count++;
      brands[b.brand].cost += n(b.total);
    });
    const days = Array.from({ length: 30 }, (_, i) => new Date(Date.parse(today) - (29 - i) * 86400000).toISOString().slice(0, 10));
    return {
      overview: { total: active.length, installed: by('INSTALLED'), inStock: by('IN_STOCK'), underService: by('UNDER_SERVICE'), replaced: all.filter((b) => b.status === 'REPLACED').length, scrapped: all.filter((b) => b.status === 'SCRAPPED').length },
      warranty: { inWarranty: active.filter((b) => wStatus(b) === 'In warranty').length, expiring: active.filter((b) => wStatus(b) === 'Expiring').length, expired: active.filter((b) => wStatus(b) === 'Expired').length },
      health: [
        { name: '< 12 months', value: active.filter((b) => ageMonths(b) < 12).length },
        { name: '12–24 months', value: active.filter((b) => ageMonths(b) >= 12 && ageMonths(b) < 24).length },
        { name: '24–36 months', value: active.filter((b) => ageMonths(b) >= 24 && ageMonths(b) < 36).length },
        { name: '> 36 months', value: active.filter((b) => ageMonths(b) >= 36).length },
      ],
      financials: {
        totalCost: Math.round(all.reduce((s, b) => s + n(b.total), 0)),
        unpaid: Math.round(all.filter((b) => b.paymentStatus !== 'PAID').reduce((s, b) => s + n(b.total), 0)),
        serviceCost30d: Math.round(services.reduce((s, x) => s + n(x.cost), 0)),
      },
      service: {
        overdue: active.filter((b) => b.nextServiceDue && iso(b.nextServiceDue) < today).length,
        dueIn7: active.filter((b) => b.nextServiceDue && iso(b.nextServiceDue) >= today && Date.parse(iso(b.nextServiceDue)) - Date.parse(today) <= 7 * 86400000).length,
        replacements30d: services.filter((s) => s.type === 'REPLACEMENT').length,
      },
      daily: days.map((d) => ({ date: d, services: services.filter((s) => iso(s.serviceDate) === d && s.type !== 'REPLACEMENT').length, replacements: services.filter((s) => iso(s.serviceDate) === d && s.type === 'REPLACEMENT').length })),
      recent: all.slice(0, 8).map((b) => ({ id: b.id, serialNo: b.serialNo, brand: b.brand, model: b.model, vehicle: b.vehicle ? formatVehicleNo(b.vehicle.regNo) : null, vendor: b.vendor.name, purchaseDate: b.purchaseDate, total: n(b.total), status: b.status })),
      brands: Object.values(brands).sort((a, b) => b.count - a.count).map((x) => ({ ...x, cost: Math.round(x.cost) })),
    };
  }
}

@Module({ controllers: [BatteryController], providers: [BatteryHooks] })
export class BatteryModule {}
