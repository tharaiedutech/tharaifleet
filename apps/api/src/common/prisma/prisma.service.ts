import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import type { RequestCtx } from '../auth/request-ctx';

/** Models that carry companyId / deletedAt / createdById / updatedById columns (from the Prisma DMMF). */
const MODEL_META = new Map<string, { company: boolean; deleted: boolean; createdBy: boolean; updatedBy: boolean }>();
for (const m of Prisma.dmmf.datamodel.models) {
  const names = new Set(m.fields.map((f) => f.name));
  MODEL_META.set(m.name, {
    company: names.has('companyId'),
    deleted: names.has('deletedAt'),
    createdBy: names.has('createdById'),
    updatedBy: names.has('updatedById'),
  });
}
export function modelMeta(model: string) {
  return MODEL_META.get(model) ?? { company: false, deleted: false, createdBy: false, updatedBy: false };
}

const READ_OPS = new Set(['findMany', 'findFirst', 'findFirstOrThrow', 'findUnique', 'findUniqueOrThrow', 'count', 'aggregate', 'groupBy']);
const WRITE_WHERE_OPS = new Set(['update', 'updateMany', 'delete', 'deleteMany', 'upsert']);

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Tenant-bound client. Every query on a model with companyId gets
   *   - where.companyId = ctx.companyId and where.deletedAt = null (reads + updates)
   *   - data.companyId / createdById / updatedById stamped (writes)
   * Pass { withDeleted: true } to see soft-deleted rows.
   */
  forTenant(ctx: Pick<RequestCtx, 'companyId' | 'userId'>, opts: { withDeleted?: boolean } = {}) {
    return this.$extends({
      name: 'tenant',
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            const meta = modelMeta(model);
            const a = (args ?? {}) as any;
            if (meta.company && (READ_OPS.has(operation) || WRITE_WHERE_OPS.has(operation))) {
              a.where = { ...(a.where ?? {}), companyId: ctx.companyId };
              if (meta.deleted && !opts.withDeleted && a.where.deletedAt === undefined) a.where.deletedAt = null;
            }
            const stamp = (d: any, create: boolean) => {
              if (!d || typeof d !== 'object') return d;
              const out = { ...d };
              if (create && meta.company && out.companyId === undefined) out.companyId = ctx.companyId;
              if (create && meta.createdBy && out.createdById === undefined) out.createdById = ctx.userId;
              if (meta.updatedBy) out.updatedById = ctx.userId;
              return out;
            };
            if (operation === 'create') a.data = stamp(a.data, true);
            if (operation === 'createMany') a.data = (Array.isArray(a.data) ? a.data : [a.data]).map((d: any) => stamp(d, true));
            if (operation === 'update' || operation === 'updateMany') a.data = stamp(a.data, false);
            if (operation === 'upsert') {
              a.create = stamp(a.create, true);
              a.update = stamp(a.update, false);
            }
            return query(a);
          },
        },
      },
    });
  }
}

export type TenantClient = ReturnType<PrismaService['forTenant']>;
