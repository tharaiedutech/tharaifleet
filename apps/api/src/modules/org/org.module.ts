import { BadRequestException, Injectable, Module, OnModuleInit } from '@nestjs/common';
import { HooksRegistry } from '../../common/crud/hooks';

/** Branch → Zone → Site → Route hooks (all CRUD is the generic /r/:resource API). */
@Injectable()
class OrgHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}

  onModuleInit() {
    this.hooks.register('zones', {
      include: { _count: { select: { sites: { where: { deletedAt: null } } } } },
      decorate(rows) {
        for (const r of rows) {
          r.sitesCount = r._count?.sites ?? 0;
          delete r._count;
        }
      },
      async beforeDelete({ db }, z) {
        if (await db.site.count({ where: { zoneId: z.id } })) throw new BadRequestException('Move or delete the sites in this zone first');
      },
    });

    this.hooks.register('sites', {
      async beforeDelete({ db }, s) {
        const [v, r] = await Promise.all([db.vehicle.count({ where: { siteId: s.id } }), db.route.count({ where: { siteId: s.id } })]);
        if (v || r) throw new BadRequestException(`Site has ${v} vehicles and ${r} routes; reassign them first`);
      },
    });

    this.hooks.register('routes', {
      detailInclude: { pickupPoints: { orderBy: { seq: 'asc' } } },
      beforeSave(_h, data) {
        // keep the order the user entered
        const pp = data.pickupPoints;
        if (pp?.create) pp.create = pp.create.map((p: any, i: number) => ({ ...p, seq: i + 1 }));
        if (data.code) data.code = String(data.code).toUpperCase();
      },
    });

    this.hooks.register('branches', {
      async beforeDelete({ db }, b) {
        if (await db.zone.count({ where: { branchId: b.id } })) throw new BadRequestException('Branch has zones; reassign them first');
      },
    });
  }
}

@Module({ providers: [OrgHooks] })
export class OrgModule {}
