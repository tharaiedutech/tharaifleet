import { Injectable } from '@nestjs/common';
import type { RequestCtx } from '../auth/request-ctx';
import type { TenantClient } from '../prisma/prisma.service';

export interface HookCtx {
  ctx: RequestCtx;
  db: TenantClient;
}

/**
 * Per-resource customisation of the generic CRUD engine.
 * `data` is the Prisma-ready payload (mutate it); `extras` holds non-column inputs
 * (password, multiref ids) pulled out of the request.
 */
export interface ResourceHooks {
  /** extra Prisma include for list + detail */
  include?: Record<string, unknown>;
  /** extra include for detail (GET /:id) only */
  detailInclude?: Record<string, unknown>;
  /** additional where for list/kpis from custom query params */
  extraWhere?(query: Record<string, string>, h: HookCtx): Record<string, unknown> | undefined;
  beforeSave?(h: HookCtx, data: any, extras: Record<string, any>, existing: any | null): Promise<void> | void;
  afterSave?(h: HookCtx, row: any, extras: Record<string, any>, existing: any | null): Promise<void> | void;
  beforeDelete?(h: HookCtx, existing: any): Promise<void> | void;
  /** after deactivate / re-activate */
  onActiveChange?(h: HookCtx, existing: any, active: boolean): Promise<void> | void;
  /** fill virtual columns on list/detail/export rows */
  decorate?(rows: any[], h: HookCtx): Promise<void> | void;
  /** strip secrets before returning */
  sanitize?(row: any): any;
}

export type CreatedListener = (resourceKey: string, h: HookCtx, row: any) => Promise<void> | void;

@Injectable()
export class HooksRegistry {
  private map = new Map<string, ResourceHooks>();
  private created: CreatedListener[] = [];
  /** cross-cutting listeners run after any generic create (e.g. approval workflows) */
  onCreated(fn: CreatedListener) {
    this.created.push(fn);
  }
  async emitCreated(resourceKey: string, h: HookCtx, row: any) {
    for (const fn of this.created) await fn(resourceKey, h, row);
  }
  register(resourceKey: string, hooks: ResourceHooks) {
    this.map.set(resourceKey, hooks);
  }
  get(resourceKey: string): ResourceHooks {
    return this.map.get(resourceKey) ?? {};
  }
}
