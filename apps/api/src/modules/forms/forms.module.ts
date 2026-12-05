import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseBody } from '../../common/validation';

const TYPES = ['text', 'number', 'date', 'select', 'checkbox', 'photo', 'signature', 'gps'];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'field';

/** Normalise builder output: stable keys, option arrays, known types */
function normaliseFields(fields: any[]) {
  const seen = new Set<string>();
  return fields.map((f, i) => {
    if (!f.label?.trim()) throw new BadRequestException(`Field ${i + 1} needs a label`);
    if (!TYPES.includes(f.type)) throw new BadRequestException(`Field "${f.label}" has an unknown type`);
    let key = f.key ? slug(f.key) : slug(f.label);
    while (seen.has(key)) key += '_2';
    seen.add(key);
    const options = Array.isArray(f.options) ? f.options : String(f.options ?? '').split(',').map((x: string) => x.trim()).filter(Boolean);
    if (f.type === 'select' && !options.length) throw new BadRequestException(`Select field "${f.label}" needs options`);
    return { key, label: f.label.trim(), type: f.type, required: !!f.required, options: f.type === 'select' ? options : undefined };
  });
}

@Injectable()
class FormHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}
  onModuleInit() {
    this.hooks.register('form-templates', {
      include: { _count: { select: { submissions: true } } },
      beforeSave(_h, data, extras, existing) {
        if ('siteIds' in extras) data.siteIds = extras.siteIds ?? [];
        if (data.fields) {
          data.fields = normaliseFields(data.fields);
          if (!data.fields.length) throw new BadRequestException({ message: 'Add at least one field', errors: { fields: 'Required' } });
          if (existing && JSON.stringify(existing.fields) !== JSON.stringify(data.fields)) data.version = { increment: 1 };
        }
      },
      decorate(rows) {
        for (const r of rows) {
          r.fieldCount = Array.isArray(r.fields) ? r.fields.length : 0;
          r.submissionCount = r._count?.submissions ?? 0;
          delete r._count;
        }
      },
    });
  }
}

@Controller('forms')
class FormsController {
  constructor(private prisma: PrismaService) {}

  /** Active templates for an event (and site) — used by the phone view */
  @Get('active')
  async active(@Ctx() ctx: RequestCtx, @Query('event') event: string, @Query('siteId') siteId?: string) {
    const rows = await this.prisma.forTenant(ctx).formTemplate.findMany({ where: { isActive: true, event: event as any } });
    return rows.filter((t) => !t.siteIds.length || !siteId || t.siteIds.includes(siteId));
  }

  @Post(':id/submit')
  async submit(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ values: z.record(z.any()), entityType: z.string().optional(), entityId: z.string().optional(), lat: z.number().optional(), lng: z.number().optional() }), body);
    const t = await this.prisma.forTenant(ctx).formTemplate.findFirst({ where: { id, isActive: true } });
    if (!t) throw new NotFoundException('Form not found or inactive');
    const fields = (t.fields as any[]) ?? [];
    const errors: Record<string, string> = {};
    for (const f of fields) {
      const v = p.values[f.key];
      const empty = v === undefined || v === null || v === '' || (f.type === 'checkbox' && v === false && f.required);
      if (f.required && empty) errors[f.key] = `${f.label} is required`;
      else if (!empty && f.type === 'number' && !Number.isFinite(Number(v))) errors[f.key] = `${f.label} must be a number`;
      else if (!empty && f.type === 'select' && !(f.options ?? []).includes(v)) errors[f.key] = `${f.label}: choose a listed option`;
    }
    if (Object.keys(errors).length) throw new BadRequestException({ message: Object.values(errors)[0], errors });
    const clean = Object.fromEntries(fields.map((f) => [f.key, p.values[f.key] ?? null]));
    return this.prisma.formSubmission.create({ data: { companyId: ctx.companyId, templateId: t.id, templateVersion: t.version, entityType: p.entityType, entityId: p.entityId, values: clean, lat: p.lat, lng: p.lng, submittedById: ctx.userId } });
  }

  @Get(':id/submissions')
  @Can('forms', 'view')
  async submissions(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const t = await this.prisma.forTenant(ctx).formTemplate.findFirst({ where: { id } });
    if (!t) throw new NotFoundException('Form not found');
    const rows = await this.prisma.formSubmission.findMany({ where: { templateId: id, companyId: ctx.companyId }, orderBy: { submittedAt: 'desc' }, take: 500 });
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.submittedById) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return { template: t, rows: rows.map((r) => ({ ...r, submittedBy: users.get(r.submittedById) ?? '' })) };
  }
}

@Module({ controllers: [FormsController], providers: [FormHooks] })
export class FormsModule {}
