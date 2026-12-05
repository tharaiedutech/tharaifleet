import { BadRequestException, Controller, Get, Injectable, Logger, Module, NotFoundException, OnModuleDestroy, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { DEFAULT_ALERT_RULES, formatDate, formatVehicleNo, todayIST } from '@tharai/shared';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { notify } from '../../common/notify';
import { PrismaService } from '../../common/prisma/prisma.service';
import { createProvider, parseRecipients, type Channel, type MessageProvider } from '../../integrations/messaging/providers';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const d0 = (s: string) => new Date(s + 'T00:00:00.000Z');
const addDays = (s: string, k: number) => new Date(Date.parse(s + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);

interface AlertItem {
  entityType: string;
  entityId: string;
  title: string;
  body?: string;
  link: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  /** distinguishes several alerts for the same entity (e.g. each document) */
  sub?: string;
}

const VEHICLE_DOCS: [string, string][] = [['insuranceExpiry', 'Insurance'], ['fitnessExpiry', 'Fitness'], ['roadTaxExpiry', 'Road tax'], ['permitExpiry', 'Permit'], ['pollutionExpiry', 'Pollution (PUC)'], ['nationalPermitExpiry', 'National permit']];
const DRIVER_DOCS: [string, string][] = [['licenseTrExpiry', 'Licence (TR)'], ['badgeExpiry', 'Badge'], ['pvcExpiry', 'Police verification'], ['bgvExpiry', 'Background verification'], ['medicalExpiry', 'Medical']];

export async function ensureAlertRules(prisma: PrismaService | any, companyId: string) {
  let created = 0;
  for (const r of DEFAULT_ALERT_RULES) {
    if (await prisma.alertRule.findFirst({ where: { companyId, key: r.key } })) continue;
    await prisma.alertRule.create({ data: { companyId, key: r.key, group: r.group as any, name: r.name, daysBefore: r.daysBefore, repeatEveryDays: r.repeatEveryDays ?? null, ageThresholdYears: r.ageThresholdYears ?? null } });
    created++;
  }
  return created;
}

@Injectable()
export class AlertsService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Alerts');
  private timer?: NodeJS.Timeout;
  private lastRun = new Map<string, string>(); // companyId → IST date
  private providers: Record<Channel, MessageProvider> = { SMS: createProvider('SMS'), EMAIL: createProvider('EMAIL'), WHATSAPP: createProvider('WHATSAPP') };

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    // daily at/after 07:00 IST; checked every 15 minutes (and once shortly after start-up)
    const tick = () => this.tick().catch((e) => this.log.warn(e.message));
    setTimeout(tick, 15_000);
    this.timer = setInterval(tick, 15 * 60_000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if ((process.env.ALERT_SCHEDULER ?? 'on') === 'off') return;
    const hourIST = new Date(Date.now() + 330 * 60000).getUTCHours();
    if (hourIST < 7) return;
    const today = todayIST();
    for (const c of await this.prisma.company.findMany({ select: { id: true } })) {
      if (this.lastRun.get(c.id) === today) continue;
      this.lastRun.set(c.id, today);
      const r = await this.run(c.id);
      this.log.log(`Daily alerts for ${c.id}: ${r.notifications} notifications, ${r.deliveries} messages`);
    }
  }

  /** Evaluate every enabled rule for a company */
  async run(companyId: string) {
    await ensureAlertRules(this.prisma, companyId);
    const rules = await this.prisma.alertRule.findMany({ where: { companyId, deletedAt: null, isEnabled: true } });
    const today = todayIST();
    const dayNo = Math.floor(Date.parse(today) / 86400000);
    const recipients = (await this.prisma.user.findMany({ where: { companyId, deletedAt: null, isActive: true, role: { name: { in: ['Admin', 'Manager'] } } }, select: { id: true } })).map((u) => u.id);
    let notifications = 0;
    let deliveries = 0;
    const summary: Record<string, number> = {};
    for (const rule of rules) {
      let items: AlertItem[] = [];
      try {
        items = await this.evaluate(companyId, rule, today);
      } catch (e: any) {
        this.log.warn(`rule ${rule.key}: ${e.message}`);
        continue;
      }
      summary[rule.key] = items.length;
      if (!items.length) continue;
      const bucket = Math.floor(dayNo / Math.max(rule.repeatEveryDays ?? 365000, 1));
      const created = [];
      for (const it of items) {
        const made = await notify(this.prisma, companyId, recipients, {
          title: it.title, body: it.body, link: it.link, severity: it.severity, group: rule.group, ruleKey: rule.key, entityType: it.entityType, entityId: it.entityId,
          dedupeKey: `${rule.key}:${it.entityId}:${it.sub ?? ''}:${bucket}`,
        });
        notifications += made.length;
        if (made.length) created.push(it);
      }
      // one digest per rule per channel (only when something new was raised today)
      if (created.length && (rule.sendSms || rule.sendEmail || rule.sendWhatsapp)) {
        const holder = await this.prisma.notification.findFirst({ where: { companyId, ruleKey: rule.key, createdAt: { gte: d0(today) } }, orderBy: { createdAt: 'desc' } });
        const text = `${rule.name}: ${created.length} alert(s)\n${created.slice(0, 10).map((i) => `• ${i.title}`).join('\n')}${created.length > 10 ? `\n…and ${created.length - 10} more` : ''}`;
        for (const [flag, channel, list] of [[rule.sendSms, 'SMS', rule.phones], [rule.sendWhatsapp, 'WHATSAPP', rule.phones], [rule.sendEmail, 'EMAIL', rule.emails]] as const) {
          if (!flag || !holder) continue;
          for (const to of parseRecipients(list, channel)) {
            const d = await this.prisma.notificationDelivery.create({ data: { notificationId: holder.id, channel, recipient: to, provider: this.providers[channel].name } });
            try {
              const r = await this.providers[channel].send(to, `Tharai Fleet · ${rule.name}`, text);
              await this.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'SENT', providerRef: r.ref, sentAt: new Date(), attempts: 1 } });
              deliveries++;
            } catch (e: any) {
              await this.prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: 'FAILED', error: String(e.message).slice(0, 300), attempts: 1 } });
            }
          }
        }
      }
    }
    return { notifications, deliveries, summary };
  }

  private async evaluate(companyId: string, rule: { key: string; daysBefore: number; ageThresholdYears: number | null }, today: string): Promise<AlertItem[]> {
    const p = this.prisma;
    const base = { companyId, deletedAt: null };
    const until = d0(addDays(today, rule.daysBefore));
    const sev = (date: Date) => (iso(date) < today ? 'CRITICAL' : Date.parse(iso(date)) - Date.parse(today) <= 7 * 86400000 ? 'HIGH' : 'MEDIUM') as AlertItem['severity'];
    const when = (date: Date) => (iso(date) < today ? `expired ${formatDate(date)}` : `expires ${formatDate(date)}`);
    switch (rule.key) {
      case 'VEHICLE_DOCS': {
        const vs = await p.vehicle.findMany({ where: { ...base, isActive: true, OR: VEHICLE_DOCS.map(([f]) => ({ [f]: { not: null, lte: until } })) } });
        return vs.flatMap((v) =>
          VEHICLE_DOCS.filter(([f]) => (v as any)[f] && (v as any)[f] <= until).map(([f, label]) => ({
            entityType: 'Vehicle', entityId: v.id, sub: f, title: `${label} ${when((v as any)[f])} · ${formatVehicleNo(v.regNo)}`, link: '/vehicles', severity: sev((v as any)[f]),
          })),
        );
      }
      case 'DRIVER_DOCS': {
        const ds = await p.driver.findMany({ where: { ...base, isActive: true, OR: DRIVER_DOCS.map(([f]) => ({ [f]: { not: null, lte: until } })) } });
        return ds.flatMap((d) =>
          DRIVER_DOCS.filter(([f]) => (d as any)[f] && (d as any)[f] <= until).map(([f, label]) => ({
            entityType: 'Driver', entityId: d.id, sub: f, title: `${label} ${when((d as any)[f])} · ${d.fullName} (${d.driverCode})`, body: `Mobile ${d.mobile}`, link: '/drivers', severity: sev((d as any)[f]),
          })),
        );
      }
      case 'TYRE_CONDITION': {
        const tyres = await p.tyre.findMany({ where: { ...base, status: 'IN_USE' }, include: { inspections: { orderBy: { inspectDate: 'desc' }, take: 1 } } });
        const vehs = new Map((await p.vehicle.findMany({ where: { id: { in: tyres.map((t) => t.currentVehicleId!).filter(Boolean) } }, select: { id: true, regNo: true } })).map((v) => [v.id, formatVehicleNo(v.regNo)]));
        const out: AlertItem[] = [];
        for (const t of tyres) {
          const c = t.inspections[0]?.condition;
          const where = `${vehs.get(t.currentVehicleId ?? '') ?? ''} ${t.currentPosition ?? ''}`.trim();
          if (c === 'POOR' || c === 'CRITICAL') out.push({ entityType: 'Tyre', entityId: t.id, sub: 'cond', title: `Tyre ${t.tyreUid} ${c.toLowerCase()} (${n(t.inspections[0].treadMm)} mm) · ${where}`, link: '/tyres/status', severity: c === 'CRITICAL' ? 'CRITICAL' : 'HIGH' });
          if (t.targetKm && n(t.runningKm) >= t.targetKm) out.push({ entityType: 'Tyre', entityId: t.id, sub: 'km', title: `Tyre ${t.tyreUid} crossed target ${t.targetKm.toLocaleString('en-IN')} km · ${where}`, link: '/tyres/status', severity: 'MEDIUM' });
        }
        return out;
      }
      case 'EMI_DUE': {
        const emis = await p.emiSchedule.findMany({ where: { status: { not: 'PAID' }, dueDate: { lte: until }, loan: { ...base, status: 'ACTIVE' } }, include: { loan: { include: { vehicle: { select: { regNo: true } } } } } });
        return emis.map((e) => ({
          entityType: 'EmiSchedule', entityId: e.id, title: `EMI ${e.installmentNo} ₹${n(e.emiAmount).toLocaleString('en-IN')} ${iso(e.dueDate) < today ? 'overdue since' : 'due'} ${formatDate(e.dueDate)} · ${e.loan.loanUid} ${e.loan.banker}${e.loan.vehicle ? ' · ' + formatVehicleNo(e.loan.vehicle.regNo) : ''}`,
          link: '/loans', severity: iso(e.dueDate) < today ? 'CRITICAL' : 'HIGH',
        }));
      }
      case 'PM_DUE': {
        const rules = await p.pmRule.findMany({ where: { ...base, isActive: true, status: { in: ['DUE_SOON', 'OVERDUE'] } }, include: { vehicle: { select: { regNo: true } } } });
        return rules.map((r) => ({ entityType: 'PmRule', entityId: r.id, title: `${r.service} ${r.status === 'OVERDUE' ? 'overdue' : 'due soon'} · ${formatVehicleNo(r.vehicle.regNo)}${r.nextDueKm ? ` (due at ${n(r.nextDueKm).toLocaleString('en-IN')} km)` : ''}`, link: '/maintenance/pm', severity: r.status === 'OVERDUE' ? 'HIGH' : 'MEDIUM' }));
      }
      case 'BATTERY': {
        const bs = await p.battery.findMany({ where: { ...base, isActive: true, OR: [{ warrantyEnd: { lte: until, gte: d0(addDays(today, -30)) } }, { nextServiceDue: { lte: until } }] }, include: { vehicle: { select: { regNo: true } } } });
        return bs.flatMap((b) => {
          const out: AlertItem[] = [];
          const v = b.vehicle ? ` · ${formatVehicleNo(b.vehicle.regNo)}` : ' · stock';
          if (b.warrantyEnd <= until) out.push({ entityType: 'Battery', entityId: b.id, sub: 'w', title: `Battery ${b.serialNo} warranty ${when(b.warrantyEnd)}${v}`, link: '/battery', severity: 'MEDIUM' });
          if (b.nextServiceDue && b.nextServiceDue <= until) out.push({ entityType: 'Battery', entityId: b.id, sub: 's', title: `Battery ${b.serialNo} service ${iso(b.nextServiceDue) < today ? 'overdue' : 'due'} ${formatDate(b.nextServiceDue)}${v}`, link: '/battery', severity: iso(b.nextServiceDue) < today ? 'HIGH' : 'LOW' });
          return out;
        });
      }
      case 'VEHICLE_AGE': {
        const years = rule.ageThresholdYears ?? 12;
        const cutoff = d0(addDays(today, -Math.round(years * 365.25)));
        const vs = await p.vehicle.findMany({ where: { ...base, isActive: true, registrationDate: { not: null, lte: cutoff } } });
        return vs.map((v) => ({ entityType: 'Vehicle', entityId: v.id, sub: 'age', title: `${formatVehicleNo(v.regNo)} is over ${years} years old (registered ${formatDate(v.registrationDate)})`, link: '/vehicles', severity: 'MEDIUM' }));
      }
      case 'ATTENDANCE_MISSING': {
        const y = addDays(today, -1);
        if (new Date(y + 'T00:00:00Z').getUTCDay() === 0) return [];
        const sites = await p.site.findMany({ where: { ...base, isActive: true }, select: { id: true, name: true } });
        const out: AlertItem[] = [];
        for (const s of sites) {
          const [veh, vAtt, drv, dAtt] = await Promise.all([
            p.vehicle.count({ where: { ...base, isActive: true, siteId: s.id } }),
            p.attendance.count({ where: { ...base, kind: 'VEHICLE', date: d0(y), vehicle: { siteId: s.id } } }),
            p.driver.count({ where: { ...base, isActive: true, siteId: s.id } }),
            p.attendance.count({ where: { ...base, kind: 'DRIVER', date: d0(y), driver: { siteId: s.id } } }),
          ]);
          const missing = veh - vAtt + (drv - dAtt);
          if (missing > 0) out.push({ entityType: 'Site', entityId: s.id, sub: y, title: `${s.name}: attendance missing for ${veh - vAtt} vehicle(s) and ${drv - dAtt} driver(s) on ${formatDate(y)}`, link: '/vehicles/attendance', severity: 'MEDIUM' });
        }
        return out;
      }
      case 'BIRTHDAY': {
        const md = today.slice(5);
        const [ds, es] = await Promise.all([p.driver.findMany({ where: { ...base, isActive: true, dob: { not: null } }, select: { id: true, fullName: true, dob: true, mobile: true } }), p.employee.findMany({ where: { ...base, isActive: true }, select: { id: true, name: true, dob: true } })]);
        return [
          ...ds.filter((d) => iso(d.dob!).slice(5) === md).map((d) => ({ entityType: 'Driver', entityId: d.id, sub: today, title: `🎂 Birthday today: ${d.fullName} (driver)`, body: `Mobile ${d.mobile}`, link: '/drivers', severity: 'LOW' as const })),
          ...es.filter((e) => iso(e.dob).slice(5) === md).map((e) => ({ entityType: 'Employee', entityId: e.id, sub: today, title: `🎂 Birthday today: ${e.name} (employee)`, link: '/employees', severity: 'LOW' as const })),
        ];
      }
      case 'TASKS': {
        const old = new Date(Date.parse(today + 'T00:00:00+05:30') - rule.daysBefore * 86400000);
        const [apr, tk, jc] = await Promise.all([
          p.approvalRequest.count({ where: { companyId, status: 'PENDING', createdAt: { lte: old } } }),
          p.ticket.count({ where: { ...base, status: { in: ['OPEN', 'IN_PROGRESS'] }, createdAt: { lte: old } } }),
          p.jobCard.count({ where: { ...base, status: { in: ['OPEN', 'IN_PROGRESS'] }, startDate: { lte: old } } }),
        ]);
        const out: AlertItem[] = [];
        if (apr) out.push({ entityType: 'Task', entityId: 'approvals', title: `${apr} approval request(s) pending for more than ${rule.daysBefore} days`, link: '/approvals', severity: 'HIGH' });
        if (tk) out.push({ entityType: 'Task', entityId: 'tickets', title: `${tk} ticket(s) open for more than ${rule.daysBefore} days`, link: '/tickets', severity: 'MEDIUM' });
        if (jc) out.push({ entityType: 'Task', entityId: 'jobcards', title: `${jc} job card(s) open for more than ${rule.daysBefore} days`, link: '/maintenance/jobcards', severity: 'MEDIUM' });
        return out;
      }
    }
    return [];
  }
}

@Controller()
class AlertsController {
  constructor(
    private svc: AlertsService,
    private prisma: PrismaService,
  ) {}

  @Post('alerts/run')
  @Can('alerts', 'edit')
  run(@Ctx() ctx: RequestCtx) {
    return this.svc.run(ctx.companyId);
  }

  @Post('alerts/seed-defaults')
  @Can('alerts', 'add')
  async seed(@Ctx() ctx: RequestCtx) {
    return { created: await ensureAlertRules(this.prisma, ctx.companyId) };
  }

  /** Recent SMS / Email / WhatsApp deliveries (outbox) */
  @Get('alerts/deliveries')
  @Can('alerts', 'view')
  deliveries(@Ctx() ctx: RequestCtx) {
    return this.prisma.notificationDelivery.findMany({ where: { notification: { companyId: ctx.companyId } }, include: { notification: { select: { title: true, ruleKey: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  // ───── bell ─────
  @Get('notifications')
  async list(@Ctx() ctx: RequestCtx, @Query('unread') unread?: string, @Query('limit') limit?: string) {
    const where = { companyId: ctx.companyId, OR: [{ userId: ctx.userId }, { userId: null }], ...(unread === '1' ? { readAt: null } : {}) };
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: Math.min(Number(limit) || 30, 200) }),
      this.prisma.notification.count({ where: { companyId: ctx.companyId, OR: [{ userId: ctx.userId }, { userId: null }], readAt: null } }),
    ]);
    return { rows, unreadCount };
  }

  @Post('notifications/:id/read')
  async read(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const nt = await this.prisma.notification.findFirst({ where: { id, companyId: ctx.companyId, OR: [{ userId: ctx.userId }, { userId: null }] } });
    if (!nt) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({ where: { id }, data: { readAt: nt.readAt ?? new Date() } });
  }

  @Post('notifications/read-all')
  async readAll(@Ctx() ctx: RequestCtx) {
    const r = await this.prisma.notification.updateMany({ where: { companyId: ctx.companyId, userId: ctx.userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: r.count };
  }
}

@Module({ controllers: [AlertsController], providers: [AlertsService], exports: [AlertsService] })
export class AlertsModule {}

export { BadRequestException };
