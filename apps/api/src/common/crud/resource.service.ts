import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  buildResourceSchema,
  formatVehicleNo,
  normalizeVehicleNo,
  RESOURCES,
  todayIST,
  type FieldDef,
  type ResourceDef,
} from '@tharai/shared';
import type { RequestCtx } from '../auth/request-ctx';
import { AuditService } from '../audit.service';
import { modelMeta, PrismaService, type TenantClient } from '../prisma/prisma.service';
import { SequenceService } from '../sequence.service';
import { dateOnly, istDayEnd, istDayStart, plain } from '../serialize';
import { parseBody } from '../validation';
import { HooksRegistry, type HookCtx } from './hooks';

export type ListQuery = Record<string, string | undefined>;

const PRISMA_MODEL_NAME = (delegate: string) => delegate.charAt(0).toUpperCase() + delegate.slice(1);
const MAX_LIMIT = 10000;

/** String columns that take part in a unique constraint (excluding companyId), from the Prisma DMMF */
const UNIQUE_CACHE = new Map<string, string[]>();
function uniqueStringFields(model: string): string[] {
  if (UNIQUE_CACHE.has(model)) return UNIQUE_CACHE.get(model)!;
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model);
  const names = new Set<string>();
  for (const f of m?.fields ?? []) if (f.isUnique && f.type === 'String' && f.name !== 'id') names.add(f.name);
  for (const group of m?.uniqueFields ?? []) for (const n of group) names.add(n);
  const out = [...names].filter((n) => n !== 'companyId' && m?.fields.find((f) => f.name === n)?.type === 'String' && !n.endsWith('Id'));
  UNIQUE_CACHE.set(model, out);
  return out;
}

@Injectable()
export class ResourceService {
  constructor(
    private prisma: PrismaService,
    private hooks: HooksRegistry,
    private seq: SequenceService,
    private audit: AuditService,
  ) {}

  def(key: string): ResourceDef {
    const d = RESOURCES[key];
    if (!d) throw new NotFoundException(`Unknown resource "${key}"`);
    return d;
  }

  hctx(ctx: RequestCtx): HookCtx {
    return { ctx, db: this.prisma.forTenant(ctx) };
  }

  private delegate(db: TenantClient, def: ResourceDef): any {
    return (db as any)[def.model];
  }

  // ───────────────────────── query building ─────────────────────────

  /** relation name for a ref field: siteId → site (or ref.relation) */
  relationOf(f: FieldDef): string {
    return f.ref?.relation ?? f.name.replace(/Id$/, '');
  }

  /** Prisma include for ref display + hook includes */
  includeFor(def: ResourceDef, detail = false): Record<string, unknown> | undefined {
    const inc: Record<string, unknown> = {};
    for (const f of def.fields) {
      if (f.type !== 'ref' || !f.ref) continue;
      const target = RESOURCES[f.ref.resource];
      const select: Record<string, boolean> = { id: true };
      select[f.ref.display ?? target?.titleField ?? 'name'] = true;
      if (target?.lookupExtra) select[target.lookupExtra] = true;
      inc[this.relationOf(f)] = { select };
    }
    const h = this.hooks.get(def.key);
    Object.assign(inc, h.include ?? {});
    if (detail) {
      for (const f of def.fields) {
        if (f.type === 'children' && !f.json) inc[f.name] = true;
      }
      Object.assign(inc, h.detailInclude ?? {});
    }
    return Object.keys(inc).length ? inc : undefined;
  }

  /** Data-scope constraint (site/branch) for non-admin users */
  scopeWhere(def: ResourceDef, ctx: RequestCtx): Record<string, unknown> {
    if (ctx.allSites) return {};
    if (def.siteField) return { [def.siteField]: { in: ctx.siteIds } };
    if (def.branchField && ctx.branchIds.length) return { [def.branchField]: { in: ctx.branchIds } };
    return {};
  }

  /** Full list where. includeActive=false → caller adds its own isActive (KPIs). */
  buildWhere(def: ResourceDef, q: ListQuery, h: HookCtx, includeActive = true): Record<string, any> {
    const AND: any[] = [this.scopeWhere(def, h.ctx)];

    if (def.hasInactive && includeActive && q.status !== 'all') {
      AND.push({ isActive: q.inactive !== '1' && q.status !== 'inactive' });
    }

    const search = q.search?.trim();
    if (search && def.searchFields.length) {
      const OR: any[] = def.searchFields.map((f) => ({ [f]: { contains: search, mode: 'insensitive' } }));
      if (def.fields.some((f) => f.type === 'vehicleNo')) {
        const norm = normalizeVehicleNo(search);
        if (norm) for (const f of def.fields.filter((x) => x.type === 'vehicleNo')) OR.push({ [f.name]: { contains: norm } });
      }
      AND.push({ OR });
    }

    if (def.dateField && (q.from || q.to)) {
      const f = def.fields.find((x) => x.name === def.dateField);
      const isDate = !f || f.type === 'date';
      const range: any = {};
      if (q.from) range.gte = isDate ? dateOnly(q.from) : istDayStart(q.from);
      if (q.to) range.lte = isDate ? dateOnly(q.to) : istDayEnd(q.to);
      AND.push({ [def.dateField]: range });
    }

    if (q.siteId && def.siteField) AND.push({ [def.siteField]: q.siteId });

    // equality filters on declared filter fields + any scalar field passed as f.<name>
    const filterNames = new Set([...(def.filters ?? []).map((f) => f.name), ...(def.kpis ?? []).flatMap((k) => Object.keys(k.filter ?? {}))]);
    for (const [k, v] of Object.entries(q)) {
      if (v === undefined || v === '') continue;
      const name = k.startsWith('f.') ? k.slice(2) : filterNames.has(k) ? k : null;
      if (!name) continue;
      const fd = def.fields.find((x) => x.name === name);
      if (!fd || fd.virtual || fd.type === 'children' || fd.type === 'multiref') continue;
      if (fd.type === 'bool') AND.push({ [name]: v === 'true' || v === '1' });
      else if (fd.type === 'number' || fd.type === 'money') AND.push({ [name]: Number(v) });
      else AND.push({ [name]: v });
    }

    // KPI tile click: expiring=<field>&days=30
    if (q.expiring) {
      const days = Number(q.days ?? 30);
      AND.push({ [q.expiring]: { not: null, lte: this.addDays(days) } });
    }

    const extra = this.hooks.get(def.key).extraWhere?.(q as Record<string, string>, h);
    if (extra) AND.push(extra);
    return { AND: AND.filter((x) => Object.keys(x).length) };
  }

  private addDays(days: number): Date {
    const d = dateOnly(todayIST())!;
    d.setUTCDate(d.getUTCDate() + days);
    return d;
  }

  orderBy(def: ResourceDef, q: ListQuery) {
    const sortField = q.sort && def.fields.find((f) => f.name === q.sort && !f.virtual && f.type !== 'children' && f.type !== 'multiref');
    if (sortField) {
      const dir = q.dir === 'desc' ? 'desc' : 'asc';
      if (sortField.type === 'ref') {
        const target = RESOURCES[sortField.ref!.resource];
        return [{ [this.relationOf(sortField)]: { [sortField.ref!.display ?? target.titleField]: dir } }, { id: 'asc' }];
      }
      return [{ [sortField.name]: dir }, { id: 'asc' }];
    }
    const s = def.defaultSort ?? { field: 'createdAt', dir: 'desc' };
    return [{ [s.field]: s.dir }, { id: 'asc' }];
  }

  // ───────────────────────── reads ─────────────────────────

  async list(key: string, ctx: RequestCtx, q: ListQuery) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), MAX_LIMIT);
    const page = Math.max(Number(q.page) || 1, 1);
    const where = this.buildWhere(def, q, h);
    const d = this.delegate(h.db, def);
    const [rows, total] = await Promise.all([
      d.findMany({ where, include: this.includeFor(def), orderBy: this.orderBy(def, q), skip: (page - 1) * limit, take: limit }),
      d.count({ where }),
    ]);
    const out = await this.finish(def, rows, h);
    return { rows: out, total, page, limit };
  }

  async kpis(key: string, ctx: RequestCtx, q: ListQuery) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const base = this.buildWhere(def, { ...q, expiring: undefined }, h, false);
    const d = this.delegate(h.db, def);
    const result: Record<string, number> = {};
    await Promise.all(
      (def.kpis ?? []).map(async (k) => {
        const where: any = { AND: [base, k.where ?? {}] };
        if (k.type === 'count') result[k.key] = await d.count({ where });
        else if (k.type === 'expiring') {
          where.AND.push({ [k.field!]: { not: null, lte: this.addDays(k.days ?? 30) } });
          result[k.key] = await d.count({ where });
        } else if (k.type === 'sum') {
          const agg = await d.aggregate({ where, _sum: { [k.field!]: true } });
          result[k.key] = Number(agg._sum[k.field!] ?? 0);
        } else if (k.type === 'sumDiff') {
          const agg = await d.aggregate({ where, _sum: { [k.field!]: true, [k.minus!]: true } });
          result[k.key] = Math.max(Number(agg._sum[k.field!] ?? 0) - Number(agg._sum[k.minus!] ?? 0), 0);
        }
      }),
    );
    return result;
  }

  async lookup(key: string, ctx: RequestCtx, q: ListQuery) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const where: any = { AND: [this.scopeWhere(def, ctx)] };
    if (def.hasInactive || def.fields.some((f) => f.name === 'isActive')) {
      if (q.all !== '1') where.AND.push({ isActive: true });
    }
    if (q.search) where.AND.push({ OR: [def.titleField, def.lookupExtra].filter(Boolean).map((f) => ({ [f!]: { contains: q.search, mode: 'insensitive' } })) });
    if (q.siteId && def.siteField && def.siteField !== 'id') where.AND.push({ [def.siteField]: q.siteId });
    for (const [k, v] of Object.entries(q)) if (k.startsWith('f.') && v) where.AND.push({ [k.slice(2)]: v });
    const select: any = { id: true, [def.titleField]: true };
    if (def.lookupExtra) select[def.lookupExtra] = true;
    if (def.siteField && def.siteField !== 'id') select[def.siteField] = true;
    const rows = await this.delegate(h.db, def).findMany({ where, select, orderBy: { [def.titleField]: 'asc' }, take: Number(q.limit) || 2000 });
    return rows.map((r: any) => ({
      value: r.id,
      label: def.titleField === 'regNo' ? formatVehicleNo(r.regNo) : String(r[def.titleField] ?? ''),
      extra: def.lookupExtra ? r[def.lookupExtra] : undefined,
      siteId: def.siteField && def.siteField !== 'id' ? r[def.siteField] : undefined,
    }));
  }

  async get(key: string, ctx: RequestCtx, id: string) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const row = await this.delegate(h.db, def).findFirst({
      where: { AND: [{ id }, this.scopeWhere(def, ctx)] },
      include: this.includeFor(def, true),
    });
    if (!row) throw new NotFoundException(`${def.label} not found`);
    const [out] = await this.finish(def, [row], h);
    return out;
  }

  private async finish(def: ResourceDef, rows: any[], h: HookCtx) {
    const hk = this.hooks.get(def.key);
    const out = plain(rows);
    if (hk.decorate) await hk.decorate(out, h);
    return out.map((r: any) => {
      delete r.passwordHash;
      return hk.sanitize ? hk.sanitize(r) : r;
    });
  }

  // ───────────────────────── writes ─────────────────────────

  /** Validated body → { data (Prisma-ready), extras (non-column inputs) } */
  prepare(def: ResourceDef, body: Record<string, any>, isUpdate: boolean) {
    const data: Record<string, any> = {};
    const extras: Record<string, any> = {};
    for (const f of def.fields) {
      if (!(f.name in body)) continue;
      const v = body[f.name];
      if (f.virtual || f.readOnly) continue;
      if (f.type === 'password' || f.type === 'multiref') {
        extras[f.name] = v;
        continue;
      }
      if (f.type === 'children') {
        const rows = (v ?? []).map((r: any, i: number) => this.convertRow(f.fields ?? [], r, i));
        if (f.json) data[f.name] = rows;
        else data[f.name] = isUpdate ? { deleteMany: {}, create: rows } : { create: rows };
        continue;
      }
      const cv = this.convertValue(f, v);
      // on create, a blank value must not override a column default (e.g. enrolledDate = today)
      if (!isUpdate && (cv === null || cv === undefined)) continue;
      data[f.name] = cv;
    }
    return { data, extras };
  }

  private convertRow(fields: FieldDef[], row: any, _i: number) {
    const out: any = {};
    for (const f of fields) if (f.name in row) out[f.name] = this.convertValue(f, row[f.name]);
    return out;
  }

  private convertValue(f: FieldDef, v: any) {
    if (v === undefined) return undefined;
    if (v === '' ) return null;
    if (v === null) return null;
    if (f.type === 'date') return dateOnly(v);
    if (f.type === 'datetime') return new Date(v);
    return v;
  }

  async create(key: string, ctx: RequestCtx, body: unknown) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const parsed = parseBody(buildResourceSchema(def, false), body);
    const { data, extras } = this.prepare(def, parsed, false);
    await this.applyAutoCodes(def, ctx, data);
    this.assertInScope(def, ctx, data);
    const hk = this.hooks.get(def.key);
    await hk.beforeSave?.(h, data, extras, null);
    const row = await this.delegate(h.db, def).create({ data });
    await hk.afterSave?.(h, row, extras, null);
    await this.hooks.emitCreated(def.key, h, row);
    this.audit.record(ctx, 'CREATE', PRISMA_MODEL_NAME(def.model), row.id, null, row);
    return this.get(key, ctx, row.id);
  }

  async update(key: string, ctx: RequestCtx, id: string, body: unknown) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const existing = await this.getRaw(def, h, id);
    const parsed = parseBody(buildResourceSchema(def, true), body);
    // partial schema keeps keys that were sent; drop undefined
    for (const k of Object.keys(parsed)) if ((parsed as any)[k] === undefined) delete (parsed as any)[k];
    const { data, extras } = this.prepare(def, parsed, true);
    this.assertInScope(def, ctx, data);
    const hk = this.hooks.get(def.key);
    await hk.beforeSave?.(h, data, extras, existing);
    const row = await this.delegate(h.db, def).update({ where: { id }, data });
    await hk.afterSave?.(h, row, extras, existing);
    this.audit.record(ctx, 'UPDATE', PRISMA_MODEL_NAME(def.model), id, existing, row);
    return this.get(key, ctx, id);
  }

  async remove(key: string, ctx: RequestCtx, id: string) {
    const def = this.def(key);
    const h = this.hctx(ctx);
    const existing = await this.getRaw(def, h, id);
    await this.hooks.get(def.key).beforeDelete?.(h, existing);
    const d = this.delegate(h.db, def);
    if (modelMeta(PRISMA_MODEL_NAME(def.model)).deleted) {
      // Soft delete: also release unique business keys (code, regNo, email…) so the same value can be re-used.
      const data: Record<string, unknown> = { deletedAt: new Date() };
      const tag = `~del~${Date.now().toString(36)}`;
      for (const f of uniqueStringFields(PRISMA_MODEL_NAME(def.model))) {
        if (typeof existing[f] === 'string') data[f] = existing[f] + tag;
      }
      await d.update({ where: { id }, data });
    }
    else await d.delete({ where: { id } });
    this.audit.record(ctx, 'DELETE', PRISMA_MODEL_NAME(def.model), id, existing, null);
    return { ok: true };
  }

  async setActive(key: string, ctx: RequestCtx, id: string, active: boolean, body: { date?: string; reason?: string } = {}) {
    const def = this.def(key);
    if (!def.hasInactive && !def.fields.some((f) => f.name === 'isActive')) throw new BadRequestException(`${def.label} cannot be deactivated`);
    const h = this.hctx(ctx);
    const existing = await this.getRaw(def, h, id);
    const data: any = { isActive: active };
    if (def.hasInactive) {
      data.inactiveDate = active ? null : dateOnly(body.date || todayIST());
      if ('inactiveReason' in existing) data.inactiveReason = active ? null : body.reason ?? null;
    }
    await this.delegate(h.db, def).update({ where: { id }, data });
    await this.hooks.get(def.key).onActiveChange?.(h, existing, active);
    this.audit.record(ctx, active ? 'REACTIVATE' : 'DEACTIVATE', PRISMA_MODEL_NAME(def.model), id, existing, data);
    return this.get(key, ctx, id);
  }

  private async getRaw(def: ResourceDef, h: HookCtx, id: string) {
    const row = await this.delegate(h.db, def).findFirst({ where: { AND: [{ id }, this.scopeWhere(def, h.ctx)] } });
    if (!row) throw new NotFoundException(`${def.label} not found`);
    return row;
  }

  private assertInScope(def: ResourceDef, ctx: RequestCtx, data: any) {
    if (ctx.allSites || !def.siteField || def.siteField === 'id') return;
    const site = data[def.siteField];
    if (site && !ctx.siteIds.includes(site)) throw new BadRequestException('You cannot assign records to a site outside your scope');
  }

  private async applyAutoCodes(def: ResourceDef, ctx: RequestCtx, data: any) {
    for (const [field, prefix] of Object.entries(def.autoCodes ?? {})) {
      if (!data[field]) data[field] = await this.seq.code(ctx.companyId, prefix);
    }
  }
}
