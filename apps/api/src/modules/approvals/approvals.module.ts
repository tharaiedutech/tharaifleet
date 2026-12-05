import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { APPROVAL_RESOURCE_MODULE, formatINR, formatVehicleNo } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry, type HookCtx } from '../../common/crud/hooks';
import { notify } from '../../common/notify';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseBody } from '../../common/validation';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/** approval module → Prisma delegate / entity type / link */
const ENTITY: Record<string, { model: string; type: string; link: (id: string) => string; label: string }> = {
  EXPENSE: { model: 'expense', type: 'Expense', link: () => '/expenses', label: 'Expense' },
  FUEL: { model: 'fuelEntry', type: 'FuelEntry', link: () => '/fuel/entries', label: 'Fuel entry' },
  TRIP: { model: 'trip', type: 'Trip', link: () => '/trips', label: 'Trip' },
  ADVANCE: { model: 'employeeAdvance', type: 'EmployeeAdvance', link: () => '/loans/advances', label: 'Advance' },
  MAINTENANCE: { model: 'maintenanceBill', type: 'MaintenanceBill', link: () => '/maintenance/bills', label: 'Maintenance bill' },
};

@Injectable()
export class ApprovalService implements OnModuleInit {
  private log = new Logger('Approvals');
  constructor(
    private prisma: PrismaService,
    private hooks: HooksRegistry,
  ) {}

  onModuleInit() {
    this.hooks.onCreated(async (key, h, row) => {
      const module = APPROVAL_RESOURCE_MODULE[key];
      if (module) await this.request(h, module, row).catch((e) => this.log.warn(`approval request failed: ${e.message}`));
    });

    this.hooks.register('approval-workflows', {
      include: { steps: { orderBy: { stepNo: 'asc' } } },
      beforeSave(_h, data) {
        const rows = data.steps?.create;
        if (!rows) return;
        if (!rows.length) throw new BadRequestException({ message: 'Add at least one approval step', errors: { steps: 'Required' } });
        for (const s of rows) if (!s.approverRoleId && !s.approverUserId) throw new BadRequestException({ message: `Step "${s.name}" needs an approver role or user`, errors: { steps: 'Approver required' } });
        data.steps.create = rows.map((s: any, i: number) => ({ ...s, stepNo: i + 1 }));
      },
      async decorate(rows, { db }) {
        const roles = new Map((await db.role.findMany({ select: { id: true, name: true } })).map((r) => [r.id, r.name]));
        const users = new Map((await db.user.findMany({ select: { id: true, name: true } })).map((u) => [u.id, u.name]));
        for (const r of rows) {
          r.stepsSummary = (r.steps ?? []).map((s: any) => `${s.stepNo}. ${s.name} (${s.approverUserId ? users.get(s.approverUserId) : roles.get(s.approverRoleId) ?? '?'}${s.thresholdAmount ? ` > ₹${n(s.thresholdAmount).toLocaleString('en-IN')}` : ''})`).join(' → ');
        }
      },
    });
  }

  /** amount, site and a one-line summary for an entity */
  private async describe(module: string, row: any) {
    const db = this.prisma;
    const veh = row.vehicleId || row.operatedVehicleId ? await db.vehicle.findUnique({ where: { id: row.vehicleId ?? row.operatedVehicleId }, select: { regNo: true, siteId: true } }) : null;
    switch (module) {
      case 'EXPENSE': {
        const cat = await db.expenseCategory.findUnique({ where: { id: row.categoryId }, select: { name: true } });
        return { amount: n(row.amount), siteId: row.siteId ?? veh?.siteId ?? null, summary: `${cat?.name ?? 'Expense'} · ${row.expenseType} · ${formatINR(row.amount)}${veh ? ' · ' + formatVehicleNo(veh.regNo) : ''}` };
      }
      case 'FUEL':
        return { amount: n(row.cost), siteId: row.siteId ?? veh?.siteId ?? null, summary: `${n(row.qty)} L ${String(row.fuelType).toLowerCase()} · ${formatINR(row.cost)}${veh ? ' · ' + formatVehicleNo(veh.regNo) : ''}` };
      case 'TRIP':
        return { amount: n(row.billingKm), siteId: row.siteId, summary: `${row.tripNo} · ${row.routeName ?? ''} · ${row.tripType}` };
      case 'ADVANCE':
        return { amount: n(row.amount), siteId: null, summary: `${row.advanceRef} · ${row.advanceType} · ${formatINR(row.amount)}` };
      case 'MAINTENANCE':
        return { amount: n(row.total), siteId: veh?.siteId ?? null, summary: `Bill ${row.billNo ?? ''} · ${formatINR(row.total)}${veh ? ' · ' + formatVehicleNo(veh.regNo) : ''}` };
    }
    return { amount: 0, siteId: null, summary: module };
  }

  /** Start an approval request if an active workflow applies; otherwise leave NOT_REQUIRED */
  async request(h: HookCtx, module: string, row: any) {
    const { ctx } = h;
    const d = await this.describe(module, row);
    const flows = await this.prisma.approvalWorkflow.findMany({
      where: { companyId: ctx.companyId, deletedAt: null, isActive: true, module, OR: [{ siteId: d.siteId ?? undefined }, { siteId: null }] },
      include: { steps: { orderBy: { stepNo: 'asc' } } },
    });
    const flow = flows.filter((f) => !f.siteId || f.siteId === d.siteId).sort((a, b) => Number(!!b.siteId) - Number(!!a.siteId)).find((f) => f.minAmount === null || d.amount >= n(f.minAmount));
    if (!flow) return null;
    const steps = flow.steps.filter((s) => s.thresholdAmount === null || d.amount >= n(s.thresholdAmount));
    if (!steps.length) return null;
    const e = ENTITY[module];
    const req = await this.prisma.approvalRequest.create({
      data: { companyId: ctx.companyId, workflowId: flow.id, module, event: 'CREATE', entityType: e.type, entityId: row.id, summary: d.summary, amount: d.amount, currentStepNo: steps[0].stepNo, totalSteps: steps.length, status: 'PENDING', submittedById: ctx.userId },
    });
    await (this.prisma as any)[e.model].update({ where: { id: row.id }, data: { approvalState: 'PENDING' } });
    await this.notifyStep(ctx.companyId, req.id, steps[0], `${e.label} waiting for your approval`, d.summary);
    return req;
  }

  private async approversOf(companyId: string, step: { approverRoleId: string | null; approverUserId: string | null }) {
    if (step.approverUserId) return [step.approverUserId];
    const users = await this.prisma.user.findMany({ where: { companyId, deletedAt: null, isActive: true, roleId: step.approverRoleId ?? '__none__' }, select: { id: true } });
    return users.map((u) => u.id);
  }

  private async notifyStep(companyId: string, requestId: string, step: any, title: string, body: string) {
    const ids = await this.approversOf(companyId, step);
    if (ids.length) await notify(this.prisma, companyId, ids, { title, body, link: '/approvals', severity: 'MEDIUM', group: 'TASKS', entityType: 'ApprovalRequest', entityId: requestId, dedupeKey: `APR:${requestId}:${step.stepNo}` });
  }

  canAct(ctx: RequestCtx, step: { approverRoleId: string | null; approverUserId: string | null }) {
    return ctx.isAdmin || step.approverUserId === ctx.userId || (!step.approverUserId && step.approverRoleId === ctx.roleId);
  }

  async decide(ctx: RequestCtx, id: string, decision: 'APPROVED' | 'REJECTED', comment?: string) {
    const req = await this.prisma.approvalRequest.findFirst({ where: { id, companyId: ctx.companyId }, include: { workflow: { include: { steps: { orderBy: { stepNo: 'asc' } } } } } });
    if (!req) throw new NotFoundException('Approval request not found');
    if (req.status !== 'PENDING') throw new BadRequestException(`Request is already ${req.status.toLowerCase()}`);
    const step = req.workflow.steps.find((s) => s.stepNo === req.currentStepNo);
    if (!step) throw new BadRequestException('Workflow step no longer exists');
    if (!this.canAct(ctx, step)) throw new ForbiddenException(`Step "${step.name}" is for another approver`);
    if (decision === 'REJECTED' && !comment?.trim()) throw new BadRequestException({ message: 'Give a reason for rejecting', errors: { comment: 'Required' } });
    await this.prisma.approvalAction.create({ data: { requestId: id, stepNo: step.stepNo, actorId: ctx.userId, decision, comment } });
    const e = ENTITY[req.module];
    const amount = n(req.amount);
    const next = decision === 'APPROVED' ? req.workflow.steps.find((s) => s.stepNo > step.stepNo && (s.thresholdAmount === null || amount >= n(s.thresholdAmount))) : undefined;
    if (next) {
      await this.prisma.approvalRequest.update({ where: { id }, data: { currentStepNo: next.stepNo } });
      await this.notifyStep(ctx.companyId, id, next, `${e.label} waiting for your approval (step ${next.stepNo})`, req.summary ?? '');
      return { status: 'PENDING', nextStep: next.name };
    }
    await this.prisma.approvalRequest.update({ where: { id }, data: { status: decision, closedAt: new Date() } });
    await (this.prisma as any)[e.model].updateMany({ where: { id: req.entityId, companyId: ctx.companyId }, data: { approvalState: decision } });
    await notify(this.prisma, ctx.companyId, [req.submittedById], {
      title: `${e.label} ${decision === 'APPROVED' ? 'approved' : 'rejected'}`, body: `${req.summary}${comment ? ` — "${comment}"` : ''}`, link: e.link(req.entityId),
      severity: decision === 'APPROVED' ? 'LOW' : 'HIGH', group: 'TASKS', dedupeKey: `APR-DONE:${id}`,
    });
    return { status: decision };
  }

  async list(ctx: RequestCtx, where: any) {
    const reqs = await this.prisma.approvalRequest.findMany({ where: { companyId: ctx.companyId, ...where }, include: { workflow: { include: { steps: true } }, actions: { orderBy: { actedAt: 'asc' } } }, orderBy: { createdAt: 'desc' }, take: 500 });
    const userIds = [...new Set(reqs.flatMap((r) => [r.submittedById, ...r.actions.map((a) => a.actorId)]))];
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return reqs.map((r) => {
      const step = r.workflow.steps.find((s) => s.stepNo === r.currentStepNo);
      return {
        id: r.id, module: r.module, event: r.event, type: ENTITY[r.module]?.label, entityId: r.entityId, summary: r.summary, amount: n(r.amount), status: r.status, createdAt: r.createdAt, closedAt: r.closedAt,
        workflow: r.workflow.name, currentStep: step?.name, progress: `${r.actions.filter((a) => a.decision === 'APPROVED').length}/${r.totalSteps}`, submittedBy: users.get(r.submittedById) ?? '',
        canAct: r.status === 'PENDING' && !!step && this.canAct(ctx, step), link: ENTITY[r.module]?.link(r.entityId),
        actions: r.actions.map((a) => ({ stepNo: a.stepNo, by: users.get(a.actorId) ?? '', decision: a.decision, comment: a.comment, at: a.actedAt })),
      };
    });
  }
}

@Controller('approvals')
class ApprovalsController {
  constructor(private svc: ApprovalService) {}

  /** Requests waiting at a step I can act on (admins see all pending) */
  @Get('pending')
  @Can('approvals', 'view')
  async pending(@Ctx() ctx: RequestCtx, @Query('all') all?: string) {
    const rows = await this.svc.list(ctx, { status: 'PENDING' });
    return all === '1' ? rows : rows.filter((r) => r.canAct);
  }

  /** History: requests I submitted / responses I gave */
  @Get('history')
  @Can('approvals', 'view')
  async history(@Ctx() ctx: RequestCtx, @Query('view') view = 'submitted') {
    return view === 'responded' ? this.svc.list(ctx, { actions: { some: { actorId: ctx.userId } } }) : this.svc.list(ctx, { submittedById: ctx.userId });
  }

  /** Timeline for one record (shown on the record) */
  @Get('for/:entityType/:entityId')
  @Can('approvals', 'view')
  forEntity(@Ctx() ctx: RequestCtx, @Param('entityType') entityType: string, @Param('entityId') entityId: string) {
    return this.svc.list(ctx, { entityType, entityId });
  }

  @Post(':id/decide')
  @Can('approvals', 'view')
  decide(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const p = parseBody(z.object({ decision: z.enum(['APPROVED', 'REJECTED']), comment: z.string().max(1000).optional() }), body);
    return this.svc.decide(ctx, id, p.decision, p.comment);
  }
}

@Module({ controllers: [ApprovalsController], providers: [ApprovalService], exports: [ApprovalService] })
export class ApprovalsModule {}
