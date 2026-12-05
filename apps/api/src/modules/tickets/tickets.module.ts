import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { formatVehicleNo } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { notify } from '../../common/notify';
import { PrismaService } from '../../common/prisma/prisma.service';
import { istDayStart } from '../../common/serialize';
import { parseBody } from '../../common/validation';

const STAGE_STATUS: Record<string, string> = { REPORTED: 'OPEN', ASSIGNED: 'IN_PROGRESS', INVESTIGATING: 'IN_PROGRESS', RESOLVED: 'RESOLVED' };

@Injectable()
class TicketHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private prisma: PrismaService,
  ) {}
  onModuleInit() {
    const prisma = this.prisma;
    this.hooks.register('tickets', {
      detailInclude: { comments: { orderBy: { createdAt: 'asc' } } },
      beforeSave(_h, data, _x, existing) {
        if (!existing) {
          data.status = 'OPEN';
          data.workflowStage = 'REPORTED';
        }
        if (data.classification === 'SOFTWARE_ISSUE' && !data.category) data.category = 'TECHNICAL';
      },
      async afterSave({ ctx }, row, _x, existing) {
        if (existing || !['HIGH', 'CRITICAL'].includes(row.priority)) return;
        // high-priority tickets alert managers + admins
        const users = await prisma.user.findMany({ where: { companyId: ctx.companyId, deletedAt: null, isActive: true, role: { name: { in: ['Admin', 'Manager'] } } }, select: { id: true } });
        await notify(prisma, ctx.companyId, users.map((u) => u.id), { title: `${row.priority} ticket ${row.ticketNo}`, body: row.subject, link: '/tickets', severity: row.priority, group: 'TASKS', entityType: 'Ticket', entityId: row.id, dedupeKey: `TKT:${row.id}` });
      },
      async decorate(rows, { db }) {
        const users = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.createdById).filter(Boolean) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
        const att = await db.attachment.groupBy({ by: ['entityId'], where: { entityType: 'Ticket', entityId: { in: rows.map((r) => r.id) } }, _count: { _all: true } });
        const cnt = new Map(att.map((a) => [a.entityId, a._count._all]));
        for (const r of rows) {
          r.reportedBy = users.get(r.createdById) ?? '';
          r.attachmentsCount = cnt.get(r.id) ?? 0;
        }
      },
    });
  }
}

@Controller('tickets')
class TicketsController {
  constructor(private prisma: PrismaService) {}

  private async get(ctx: RequestCtx, id: string) {
    const t = await this.prisma.forTenant(ctx).ticket.findFirst({ where: { id } });
    if (!t) throw new NotFoundException('Ticket not found');
    return t;
  }

  @Get(':id/comments')
  @Can('tickets', 'view')
  async comments(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    await this.get(ctx, id);
    const rows = await this.prisma.ticketComment.findMany({ where: { ticketId: id }, orderBy: { createdAt: 'asc' } });
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.authorId) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return rows.map((r) => ({ ...r, author: users.get(r.authorId) ?? '' }));
  }

  @Post(':id/comments')
  @Can('tickets', 'view')
  async comment(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const { text } = parseBody(z.object({ text: z.string().trim().min(1).max(4000) }), body);
    const t = await this.get(ctx, id);
    const c = await this.prisma.ticketComment.create({ data: { ticketId: id, authorId: ctx.userId, body: text } });
    if (t.createdById && t.createdById !== ctx.userId) await notify(this.prisma, ctx.companyId, [t.createdById], { title: `Reply on ${t.ticketNo}`, body: text.slice(0, 200), link: '/tickets', severity: 'LOW', group: 'TASKS' });
    return c;
  }

  /** Move a ticket along REPORTED → ASSIGNED → INVESTIGATING → RESOLVED (and close / reopen) */
  @Post(':id/stage')
  @Can('tickets', 'edit')
  async stage(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ stage: z.enum(['REPORTED', 'ASSIGNED', 'INVESTIGATING', 'RESOLVED']).optional(), close: z.boolean().optional(), reopen: z.boolean().optional(), note: z.string().optional() }), body);
    const t = await this.get(ctx, id);
    const data: any = {};
    if (p.close) {
      if (t.status !== 'RESOLVED') throw new BadRequestException('Resolve the ticket before closing it');
      Object.assign(data, { status: 'CLOSED', closedAt: new Date() });
    } else if (p.reopen) Object.assign(data, { status: 'OPEN', workflowStage: 'REPORTED', closedAt: null });
    else if (p.stage) Object.assign(data, { workflowStage: p.stage, status: STAGE_STATUS[p.stage], closedAt: p.stage === 'RESOLVED' ? new Date() : null });
    else throw new BadRequestException('Nothing to change');
    const row = await this.prisma.forTenant(ctx).ticket.update({ where: { id }, data });
    await this.prisma.ticketComment.create({ data: { ticketId: id, authorId: ctx.userId, body: `${p.close ? 'Closed' : p.reopen ? 'Re-opened' : `Moved to ${p.stage!.toLowerCase()}`}${p.note ? ` — ${p.note}` : ''}` } });
    return row;
  }

  /** Management Summary */
  @Get('summary/all')
  @Can('tickets', 'view')
  async summary(@Ctx() ctx: RequestCtx, @Query('from') from?: string) {
    const db = this.prisma.forTenant(ctx);
    const where = from ? { createdAt: { gte: istDayStart(from) } } : {};
    const rows = await db.ticket.findMany({ where, include: { vehicle: { select: { regNo: true } } } });
    const group = (k: (t: (typeof rows)[number]) => string | null) => {
      const m: Record<string, number> = {};
      rows.forEach((t) => {
        const key = k(t) ?? '—';
        m[key] = (m[key] ?? 0) + 1;
      });
      return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    };
    const closed = rows.filter((t) => t.closedAt);
    const avgHrs = closed.length ? Math.round((closed.reduce((s, t) => s + (t.closedAt!.getTime() - t.createdAt.getTime()), 0) / closed.length / 3600000) * 10) / 10 : null;
    return {
      total: rows.length,
      open: rows.filter((t) => ['OPEN', 'IN_PROGRESS'].includes(t.status)).length,
      avgResolutionHrs: avgHrs,
      byStatus: group((t) => t.status),
      byStage: group((t) => t.workflowStage),
      byCategory: group((t) => t.category),
      byType: group((t) => t.incidentType),
      byPriority: group((t) => t.priority),
      byVehicle: group((t) => (t.vehicle ? formatVehicleNo(t.vehicle.regNo) : null)).filter((x) => x.name !== '—').slice(0, 8),
    };
  }
}

@Module({ controllers: [TicketsController], providers: [TicketHooks] })
export class TicketsModule {}
