import { BadRequestException, Controller, Get, Injectable, Module, OnModuleInit, Query } from '@nestjs/common';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService, type TenantClient } from '../../common/prisma/prisma.service';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * AdBlue stock flow: purchase (central) → distribution (to site) → vehicle entries / returns.
 *   central = purchased − distributed
 *   site    = distributed − filled into vehicles − returned
 */
async function stock(db: TenantClient, siteIds?: string[]) {
  const siteWhere = siteIds ? { siteId: { in: siteIds } } : {};
  const [p, d, e, r] = await Promise.all([
    db.adBluePurchase.aggregate({ where: { status: { not: 'ORDERED' } }, _sum: { litres: true } }),
    db.adBlueDistribution.groupBy({ by: ['siteId'], where: siteWhere, _sum: { litres: true } }),
    db.adBlueEntry.groupBy({ by: ['siteId'], where: siteWhere, _sum: { litres: true } }),
    db.adBlueReturn.groupBy({ by: ['siteId'], where: siteWhere, _sum: { litres: true } }),
  ]);
  const sites = new Map<string, { distributed: number; used: number; returned: number }>();
  const get = (id: string | null) => sites.get(id ?? '') ?? sites.set(id ?? '', { distributed: 0, used: 0, returned: 0 }).get(id ?? '')!;
  d.forEach((x) => (get(x.siteId).distributed += n(x._sum.litres)));
  e.forEach((x) => (get(x.siteId).used += n(x._sum.litres)));
  r.forEach((x) => (get(x.siteId).returned += n(x._sum.litres)));
  const distributed = d.reduce((a, x) => a + n(x._sum.litres), 0);
  return { purchased: r1(n(p._sum.litres)), distributed: r1(distributed), central: r1(n(p._sum.litres) - distributed), sites };
}

@Injectable()
class AdBlueHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}
  onModuleInit() {
    this.hooks.register('adblue-distribution', {
      async beforeSave({ db }, data, _x, existing) {
        const s = await stock(db);
        const avail = s.central + n(existing?.litres);
        if (n(data.litres ?? existing?.litres) > avail + 0.01) throw new BadRequestException({ message: `Only ${avail} L in central stock`, errors: { litres: `Max ${avail} L` } });
      },
    });
    this.hooks.register('adblue-entry', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        if (!m.siteId && m.vehicleId) {
          const v = await db.vehicle.findFirst({ where: { id: m.vehicleId }, select: { siteId: true } });
          if (v?.siteId) data.siteId = m.siteId = v.siteId;
        }
        if (m.siteId) {
          const s = (await stock(db, [m.siteId])).sites.get(m.siteId);
          const avail = r1((s?.distributed ?? 0) - (s?.used ?? 0) - (s?.returned ?? 0) + n(existing?.litres));
          if (n(m.litres) > avail + 0.01) throw new BadRequestException({ message: `Only ${avail} L AdBlue left at this site`, errors: { litres: `Max ${avail} L` } });
        }
        data.kmSinceLast = null;
        if (m.odometer != null) {
          const prev = await db.adBlueEntry.findFirst({
            where: { vehicleId: m.vehicleId, entryDate: { lt: m.entryDate }, odometer: { not: null }, ...(existing ? { id: { not: existing.id } } : {}) },
            orderBy: { entryDate: 'desc' },
          });
          if (prev) data.kmSinceLast = Math.max(n(m.odometer) - n(prev.odometer), 0);
        }
      },
    });
    this.hooks.register('adblue-return', {
      async beforeSave({ db }, data, _x, existing) {
        const m = { ...(existing ?? {}), ...data };
        const s = (await stock(db, [m.siteId])).sites.get(m.siteId);
        const avail = r1((s?.distributed ?? 0) - (s?.used ?? 0) - (s?.returned ?? 0) + n(existing?.litres));
        if (n(m.litres) > avail + 0.01) throw new BadRequestException({ message: `Only ${avail} L AdBlue at this site to return`, errors: { litres: `Max ${avail} L` } });
      },
    });
  }
}

@Controller('adblue')
class AdBlueController {
  constructor(private prisma: PrismaService) {}

  /** Total / Distributed / Remaining + per-site balance */
  @Get('stock')
  @Can('adblue.purchase', 'view')
  async getStock(@Ctx() ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const s = await stock(db, ctx.allSites ? undefined : ctx.siteIds);
    const siteRows = await db.site.findMany({ where: { id: { in: [...s.sites.keys()].filter(Boolean) } }, select: { id: true, name: true } });
    return {
      purchased: s.purchased,
      distributed: s.distributed,
      remaining: s.central,
      sites: siteRows.map((x) => {
        const v = s.sites.get(x.id)!;
        return { siteId: x.id, site: x.name, distributed: r1(v.distributed), used: r1(v.used), returned: r1(v.returned), balance: r1(v.distributed - v.used - v.returned) };
      }),
    };
  }
}

@Module({ controllers: [AdBlueController], providers: [AdBlueHooks] })
export class AdBlueModule {}
