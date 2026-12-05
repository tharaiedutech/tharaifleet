import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ATTENDANCE_CODES, formatVehicleNo, parseDateInput, todayIST, type AttendanceKindKey, type PermAction } from '@tharai/shared';
import { z } from 'zod';
import { Ctx } from '../../common/auth/decorators';
import { can, type RequestCtx } from '../../common/auth/request-ctx';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';

const KIND = z.enum(['VEHICLE', 'DRIVER', 'EMPLOYEE', 'SUPERVISOR']);
type Kind = z.infer<typeof KIND>;

const MODULE: Record<Kind, string> = {
  VEHICLE: 'vehicles.attendance',
  DRIVER: 'drivers.attendance',
  EMPLOYEE: 'employees.attendance',
  SUPERVISOR: 'supervisors.attendance',
};
const SUBJECT_FIELD: Record<Kind, 'vehicleId' | 'driverId' | 'employeeId' | 'supervisorId'> = {
  VEHICLE: 'vehicleId',
  DRIVER: 'driverId',
  EMPLOYEE: 'employeeId',
  SUPERVISOR: 'supervisorId',
};
const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** Haversine distance in metres */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function monthDays(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new BadRequestException('month must be YYYY-MM');
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1, i + 1));
    const iso = d.toISOString().slice(0, 10);
    return { date: iso, label: `${String(i + 1).padStart(2, '0')} ${DAY_NAMES[d.getUTCDay()]}`, weekday: d.getUTCDay() };
  });
}

@Injectable()
export class AttendanceService {
  constructor(private prisma: PrismaService) {}

  assert(ctx: RequestCtx, kind: Kind, action: PermAction) {
    if (!can(ctx, MODULE[kind], action)) throw new ForbiddenException(`You do not have "${action}" permission on ${MODULE[kind]}`);
  }

  /** Rows (subjects) for a grid, respecting site scope */
  async subjects(ctx: RequestCtx, kind: Kind, opts: { siteId?: string; search?: string; branchId?: string }) {
    const db = this.prisma.forTenant(ctx);
    const s = opts.search?.trim();
    const siteScope = (field = 'siteId') => {
      if (opts.siteId) return { [field]: opts.siteId };
      if (!ctx.allSites) return { [field]: { in: ctx.siteIds } };
      return {};
    };
    switch (kind) {
      case 'VEHICLE': {
        const rows = await db.vehicle.findMany({
          where: { isActive: true, ...siteScope(), ...(s ? { regNo: { contains: s.toUpperCase().replace(/[^A-Z0-9]/g, '') } } : {}) },
          select: { id: true, regNo: true, vehicleType: true, site: { select: { name: true } } },
          orderBy: { regNo: 'asc' },
        });
        return rows.map((r) => ({ id: r.id, name: formatVehicleNo(r.regNo), sub: [r.vehicleType, r.site?.name].filter(Boolean).join(' · '), joined: null as string | null, left: null as string | null }));
      }
      case 'DRIVER': {
        const rows = await db.driver.findMany({
          where: { isActive: true, ...siteScope(), ...(s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { driverCode: { contains: s, mode: 'insensitive' } }] } : {}) },
          select: { id: true, fullName: true, driverCode: true, dateOfJoining: true, site: { select: { name: true } } },
          orderBy: { fullName: 'asc' },
        });
        return rows.map((r) => ({ id: r.id, name: r.fullName, sub: [r.driverCode, r.site?.name].filter(Boolean).join(' · '), joined: r.dateOfJoining?.toISOString().slice(0, 10) ?? null, left: null }));
      }
      case 'EMPLOYEE': {
        const rows = await db.employee.findMany({
          where: {
            isActive: true,
            ...(opts.branchId ? { branchId: opts.branchId } : !ctx.allSites && ctx.branchIds.length ? { branchId: { in: ctx.branchIds } } : {}),
            ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}),
          },
          select: { id: true, name: true, employeeCode: true, designation: true, dateOfJoining: true },
          orderBy: { name: 'asc' },
        });
        return rows.map((r) => ({ id: r.id, name: r.name, sub: [r.employeeCode, r.designation].filter(Boolean).join(' · '), joined: r.dateOfJoining?.toISOString().slice(0, 10) ?? null, left: null }));
      }
      case 'SUPERVISOR': {
        const siteFilter = opts.siteId ? { sites: { some: { siteId: opts.siteId } } } : !ctx.allSites ? { sites: { some: { siteId: { in: ctx.siteIds } } } } : {};
        const rows = await db.supervisor.findMany({
          where: { isActive: true, ...siteFilter, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) },
          select: { id: true, name: true, phone: true, sites: { select: { site: { select: { name: true } } } } },
          orderBy: { name: 'asc' },
        });
        return rows.map((r) => ({ id: r.id, name: r.name, sub: r.sites.map((x) => x.site.name).join(', '), joined: null, left: null }));
      }
    }
  }

  async grid(ctx: RequestCtx, q: { kind: Kind; month: string; siteId?: string; search?: string; branchId?: string }) {
    const days = monthDays(q.month);
    const subjects = await this.subjects(ctx, q.kind, q);
    const field = SUBJECT_FIELD[q.kind];
    const rows = await this.prisma.forTenant(ctx).attendance.findMany({
      where: {
        kind: q.kind,
        date: { gte: dateOnly(days[0].date)!, lte: dateOnly(days[days.length - 1].date)! },
        [field]: { in: subjects.map((s) => s.id) },
      },
    });
    const today = todayIST();
    const bySubject = new Map<string, Record<string, any>>();
    for (const r of rows) {
      const sid = (r as any)[field] as string;
      const cells = bySubject.get(sid) ?? {};
      cells[r.date.toISOString().slice(0, 10)] = {
        code: r.code,
        remarks: r.remarks,
        checkInAt: r.checkInAt,
        checkOutAt: r.checkOutAt,
        checkInAddress: r.checkInAddress,
        checkOutAddress: r.checkOutAddress,
      };
      bySubject.set(sid, cells);
    }
    // Driver attendance summary shows advances given in the month
    const advances = new Map<string, number>();
    if (q.kind === 'DRIVER') {
      const adv = await this.prisma.forTenant(ctx).employeeAdvance.groupBy({
        by: ['driverId'],
        where: { driverId: { in: subjects.map((s) => s.id) }, requestDate: { gte: dateOnly(days[0].date)!, lte: dateOnly(days[days.length - 1].date)! }, approvalState: { not: 'REJECTED' } },
        _sum: { amount: true },
      });
      adv.forEach((a) => a.driverId && advances.set(a.driverId, Number(a._sum.amount ?? 0)));
    }
    return {
      kind: q.kind,
      month: q.month,
      days,
      codes: ATTENDANCE_CODES[q.kind as AttendanceKindKey],
      rows: subjects.map((s) => {
        const cells = bySubject.get(s.id) ?? {};
        const counts: Record<string, number> = {};
        let noEntry = 0;
        for (const d of days) {
          const c = cells[d.date]?.code;
          if (c) counts[c] = (counts[c] ?? 0) + 1;
          else if (d.date <= today) noEntry++;
        }
        return { ...s, cells, counts, noEntry, advance: advances.get(s.id) ?? 0 };
      }),
    };
  }

  /**
   * Performance grid (VEHICLE / DRIVER): daily Operated / Non-operated (or Present / Absent) derived from
   * attendance + ended trips, with trips and KM totals.
   */
  async performance(ctx: RequestCtx, q: { kind: 'VEHICLE' | 'DRIVER'; month: string; siteId?: string; search?: string }) {
    const days = monthDays(q.month);
    const subjects = await this.subjects(ctx, q.kind, q);
    const ids = subjects.map((s) => s.id);
    const db = this.prisma.forTenant(ctx);
    const range = { gte: dateOnly(days[0].date)!, lte: dateOnly(days[days.length - 1].date)! };
    const tripField = q.kind === 'VEHICLE' ? 'operatedVehicleId' : 'operatedDriverId';
    const [att, trips] = await Promise.all([
      db.attendance.findMany({ where: { kind: q.kind, [SUBJECT_FIELD[q.kind]]: { in: ids }, date: range }, select: { vehicleId: true, driverId: true, date: true, code: true } }),
      db.trip.findMany({ where: { [tripField]: { in: ids }, status: 'ENDED', tripDate: range }, select: { operatedVehicleId: true, operatedDriverId: true, tripDate: true, odometerKm: true, billingKm: true } }),
    ]);
    const key = (id: string | null, d: Date) => `${id}|${d.toISOString().slice(0, 10)}`;
    const attMap = new Map(att.map((a) => [key(q.kind === 'VEHICLE' ? a.vehicleId : a.driverId, a.date), a.code]));
    const tripMap = new Map<string, { n: number; km: number }>();
    for (const t of trips) {
      const k = key(q.kind === 'VEHICLE' ? t.operatedVehicleId : t.operatedDriverId, t.tripDate);
      const c = tripMap.get(k) ?? { n: 0, km: 0 };
      c.n++;
      c.km += Number(t.odometerKm ?? t.billingKm ?? 0);
      tripMap.set(k, c);
    }
    const today = todayIST();
    const positive = q.kind === 'VEHICLE' ? new Set(['OPERATED']) : new Set(['P', 'HD']);
    const codes =
      q.kind === 'VEHICLE'
        ? [
            { code: 'OP', label: 'Operated', short: 'OP', color: '#b7eb8f', positive: true },
            { code: 'NOP', label: 'Non Operated', short: 'NO', color: '#ffa39e' },
          ]
        : [
            { code: 'P', label: 'Present', short: 'P', color: '#b7eb8f', positive: true },
            { code: 'A', label: 'Absent', short: 'A', color: '#ffa39e' },
          ];
    return {
      days,
      codes,
      rows: subjects.map((s) => {
        const cells: Record<string, any> = {};
        let good = 0, bad = 0, noEntry = 0, tripsN = 0, km = 0;
        for (const d of days) {
          const k = `${s.id}|${d.date}`;
          const a = attMap.get(k);
          const t = tripMap.get(k);
          if (t) {
            tripsN += t.n;
            km += t.km;
          }
          let code: string | undefined;
          if (t || (a && positive.has(a))) code = q.kind === 'VEHICLE' ? 'OP' : 'P';
          else if (a && !['WO', 'H', 'PL', 'NJ'].includes(a)) code = q.kind === 'VEHICLE' ? 'NOP' : 'A';
          if (code === 'OP' || code === 'P') good++;
          else if (code) bad++;
          else if (d.date <= today) noEntry++;
          if (code) cells[d.date] = { code, trips: t?.n ?? 0, km: Math.round(t?.km ?? 0), att: a };
        }
        return { ...s, cells, summary: { good, bad, noEntry, trips: tripsN, km: Math.round(km) } };
      }),
    };
  }

  /** Excel attendance upload: columns ID (reg no / driver ID / employee ID / supervisor email), Date, Status */
  async importExcel(ctx: RequestCtx, kind: Kind, buffer: Buffer) {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any).catch(() => {
      throw new BadRequestException('Could not read the file. Upload the .xlsx template.');
    });
    const ws = wb.worksheets[0];
    const db = this.prisma.forTenant(ctx);
    const lookup = new Map<string, string>();
    for (const s of await this.subjects(ctx, kind, {})) lookup.set(s.name.replace(/\s+/g, '').toUpperCase(), s.id);
    if (kind === 'DRIVER') (await db.driver.findMany({ where: { isActive: true }, select: { id: true, driverCode: true } })).forEach((d) => lookup.set(d.driverCode.toUpperCase(), d.id));
    if (kind === 'EMPLOYEE') (await db.employee.findMany({ where: { isActive: true }, select: { id: true, employeeCode: true } })).forEach((d) => lookup.set(d.employeeCode.toUpperCase(), d.id));
    if (kind === 'SUPERVISOR') (await db.supervisor.findMany({ where: { isActive: true }, select: { id: true, email: true } })).forEach((d) => lookup.set(d.email.toUpperCase(), d.id));
    const valid = new Map(ATTENDANCE_CODES[kind as AttendanceKindKey].flatMap((c) => [[c.code.toUpperCase(), c.code], [c.label.toUpperCase(), c.code], [c.short.toUpperCase(), c.code]]));
    let saved = 0;
    const errors: { row: number; error: string }[] = [];
    const rows: { rowNo: number; id: string; date: string; code: string }[] = [];
    ws?.eachRow((row, rowNo) => {
      if (rowNo === 1) return;
      const cellText = (i: number) => {
        const v: any = row.getCell(i).value;
        return v && typeof v === 'object' && 'text' in v ? String(v.text) : v instanceof Date ? v : v === null || v === undefined ? '' : String(v);
      };
      const rawId = String(cellText(1)).replace(/\s+/g, '').toUpperCase();
      if (!rawId) return;
      const rawDate: any = row.getCell(2).value;
      const date = rawDate instanceof Date ? rawDate.toISOString().slice(0, 10) : parseDateInput(rawDate);
      const code = valid.get(String(cellText(3)).trim().toUpperCase());
      const id = lookup.get(rawId);
      if (!id) errors.push({ row: rowNo, error: `"${cellText(1)}" not found` });
      else if (!date) errors.push({ row: rowNo, error: 'Bad date (use DD-MM-YYYY)' });
      else if (!code) errors.push({ row: rowNo, error: `Unknown status "${cellText(3)}"` });
      else rows.push({ rowNo, id, date, code });
    });
    for (const r of rows) {
      try {
        await this.setCell(ctx, { kind, subjectId: r.id, date: r.date, code: r.code });
        saved++;
      } catch (e: any) {
        errors.push({ row: r.rowNo, error: e?.response?.message ?? e.message });
      }
    }
    return { saved, errors };
  }

  async importTemplate(ctx: RequestCtx, kind: Kind) {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Attendance');
    const idLabel = { VEHICLE: 'Vehicle No', DRIVER: 'Driver ID', EMPLOYEE: 'Employee ID', SUPERVISOR: 'Supervisor Email' }[kind];
    ws.columns = [{ header: `${idLabel} *`, width: 22 }, { header: 'Date (DD-MM-YYYY) *', width: 20 }, { header: 'Status *', width: 18 }];
    ws.getRow(1).font = { bold: true };
    const today = todayIST().split('-').reverse().join('-');
    const subjects = await this.subjects(ctx, kind, {});
    for (const s of subjects.slice(0, 500)) ws.addRow([kind === 'DRIVER' ? s.sub?.split(' · ')[0] ?? s.name : s.name, today, ATTENDANCE_CODES[kind as AttendanceKindKey][0].code]);
    const help = wb.addWorksheet('Status Codes');
    help.addRow(['Code', 'Meaning']).font = { bold: true };
    ATTENDANCE_CODES[kind as AttendanceKindKey].forEach((c) => help.addRow([c.code, c.label]));
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  async setCell(ctx: RequestCtx, b: { kind: Kind; subjectId: string; date: string; code: string | null; remarks?: string | null }) {
    const valid = ATTENDANCE_CODES[b.kind as AttendanceKindKey].map((c) => c.code);
    if (b.code && !valid.includes(b.code)) throw new BadRequestException(`Invalid code ${b.code} for ${b.kind}`);
    await this.assertSubject(ctx, b.kind, [b.subjectId]);
    const db = this.prisma.forTenant(ctx);
    const field = SUBJECT_FIELD[b.kind];
    const date = dateOnly(b.date)!;
    const existing = await db.attendance.findFirst({ where: { [field]: b.subjectId, date } });
    if (!b.code) {
      if (existing) await db.attendance.delete({ where: { id: existing.id } });
      return { ok: true, cleared: true };
    }
    if (existing) {
      await db.attendance.update({ where: { id: existing.id }, data: { code: b.code, remarks: b.remarks ?? existing.remarks } });
    } else {
      await db.attendance.create({ data: { companyId: ctx.companyId, kind: b.kind, date, code: b.code, remarks: b.remarks ?? null, [field]: b.subjectId } });
    }
    return { ok: true };
  }

  /** Mark many subjects for one date (e.g. "mark all present"), skipping days already entered unless overwrite */
  async bulk(ctx: RequestCtx, b: { kind: Kind; date: string; subjectIds: string[]; code: string; overwrite?: boolean }) {
    let n = 0;
    for (const id of b.subjectIds) {
      if (!b.overwrite) {
        const ex = await this.prisma.forTenant(ctx).attendance.findFirst({ where: { [SUBJECT_FIELD[b.kind]]: id, date: dateOnly(b.date)! } });
        if (ex) continue;
      }
      await this.setCell(ctx, { kind: b.kind, subjectId: id, date: b.date, code: b.code });
      n++;
    }
    return { updated: n };
  }

  /** Per-day counts by code for the calendar plot */
  async plot(ctx: RequestCtx, q: { kind: Kind; from: string; to: string; siteId?: string; branchId?: string }) {
    const subjects = await this.subjects(ctx, q.kind, q);
    const field = SUBJECT_FIELD[q.kind];
    const grouped = await this.prisma.forTenant(ctx).attendance.groupBy({
      by: ['date', 'code'],
      where: { kind: q.kind, date: { gte: dateOnly(q.from)!, lte: dateOnly(q.to)! }, [field]: { in: subjects.map((s) => s.id) } },
      _count: { _all: true },
    });
    const byDate: Record<string, Record<string, number>> = {};
    for (const g of grouped) {
      const d = g.date.toISOString().slice(0, 10);
      byDate[d] ??= {};
      byDate[d][g.code] = g._count._all;
    }
    return { total: subjects.length, codes: ATTENDANCE_CODES[q.kind as AttendanceKindKey], days: byDate };
  }

  private async assertSubject(ctx: RequestCtx, kind: Kind, ids: string[]) {
    const allowed = new Set((await this.subjects(ctx, kind, {})).map((s) => s.id));
    for (const id of ids) if (!allowed.has(id)) throw new BadRequestException('Record not found or outside your sites');
  }

  // ───── supervisor geo-fenced check-in / check-out ─────

  async checkIn(ctx: RequestCtx, b: { lat: number; lng: number; address?: string }, out: boolean) {
    if (!ctx.supervisorId) throw new ForbiddenException('Only supervisors can check in');
    const db = this.prisma.forTenant(ctx);
    const sup = await db.supervisor.findFirst({
      where: { id: ctx.supervisorId },
      include: { sites: { include: { site: { select: { id: true, name: true, lat: true, lng: true } } } } },
    });
    if (!sup) throw new ForbiddenException('Supervisor profile not found');
    const withLoc = sup.sites.map((s) => s.site).filter((s) => s.lat !== null && s.lng !== null);
    if (!withLoc.length) throw new BadRequestException('None of your sites has a map location; ask the admin to set one');
    const nearest = withLoc
      .map((s) => ({ site: s, d: distanceM(b.lat, b.lng, Number(s.lat), Number(s.lng)) }))
      .sort((a, c) => a.d - c.d)[0];
    if (nearest.d > sup.rangeMeters) {
      throw new BadRequestException(
        `You are ${Math.round(nearest.d)} m from ${nearest.site.name}. Check-${out ? 'out' : 'in'} is allowed within ${sup.rangeMeters} m.`,
      );
    }
    const date = dateOnly(todayIST())!;
    const existing = await db.attendance.findFirst({ where: { supervisorId: sup.id, date } });
    const now = new Date();
    if (out) {
      if (!existing?.checkInAt) throw new BadRequestException('Check in first');
      await db.attendance.update({ where: { id: existing.id }, data: { checkOutAt: now, checkOutLat: b.lat, checkOutLng: b.lng, checkOutAddress: b.address ?? nearest.site.name } });
    } else if (existing) {
      if (existing.checkInAt) throw new BadRequestException('Already checked in today');
      await db.attendance.update({ where: { id: existing.id }, data: { code: 'P', checkInAt: now, checkInLat: b.lat, checkInLng: b.lng, checkInAddress: b.address ?? nearest.site.name, siteId: nearest.site.id, source: 'AUTO' } });
    } else {
      await db.attendance.create({
        data: {
          companyId: ctx.companyId, kind: 'SUPERVISOR', supervisorId: sup.id, date, code: 'P', siteId: nearest.site.id, source: 'AUTO',
          checkInAt: now, checkInLat: b.lat, checkInLng: b.lng, checkInAddress: b.address ?? nearest.site.name,
        },
      });
    }
    return { ok: true, site: nearest.site.name, distanceM: Math.round(nearest.d), at: now };
  }

  async myToday(ctx: RequestCtx) {
    if (!ctx.supervisorId) return null;
    const row = await this.prisma.forTenant(ctx).attendance.findFirst({ where: { supervisorId: ctx.supervisorId, date: dateOnly(todayIST())! }, include: { site: { select: { name: true } } } });
    return row;
  }
}

@Controller('attendance')
class AttendanceController {
  constructor(private svc: AttendanceService) {}

  @Get('grid')
  grid(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(z.object({ kind: KIND, month: z.string(), siteId: z.string().optional(), search: z.string().optional(), branchId: z.string().optional() }), q);
    this.svc.assert(ctx, p.kind, 'view');
    return this.svc.grid(ctx, p);
  }

  @Put('cell')
  cell(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(
      z.object({ kind: KIND, subjectId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), code: z.string().nullable(), remarks: z.string().nullable().optional() }),
      body,
    );
    this.svc.assert(ctx, p.kind, 'edit');
    return this.svc.setCell(ctx, p);
  }

  @Put('bulk')
  bulk(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(
      z.object({ kind: KIND, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), subjectIds: z.array(z.string()).max(2000), code: z.string(), overwrite: z.boolean().optional() }),
      body,
    );
    this.svc.assert(ctx, p.kind, 'edit');
    return this.svc.bulk(ctx, p);
  }

  @Get('performance')
  performance(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(z.object({ kind: z.enum(['VEHICLE', 'DRIVER']), month: z.string(), siteId: z.string().optional(), search: z.string().optional() }), q);
    const mod = p.kind === 'VEHICLE' ? 'vehicles.performance' : 'drivers.performance';
    if (!can(ctx, mod, 'view')) throw new ForbiddenException(`You do not have "view" permission on ${mod}`);
    return this.svc.performance(ctx, p);
  }

  @Get('import/template')
  async template(@Ctx() ctx: RequestCtx, @Query('kind') kind: string, @Res() res: Response) {
    const k = KIND.parse(kind);
    this.svc.assert(ctx, k, 'edit');
    const buf = await this.svc.importTemplate(ctx, k);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${k.toLowerCase()}-attendance-template.xlsx"`);
    res.send(buf);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  import(@Ctx() ctx: RequestCtx, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: any) {
    const k = KIND.parse(body?.kind);
    this.svc.assert(ctx, k, 'edit');
    if (!file) throw new BadRequestException('Attach the filled template as "file"');
    return this.svc.importExcel(ctx, k, file.buffer);
  }

  @Get('plot')
  plot(@Ctx() ctx: RequestCtx, @Query() q: any) {
    const p = parseBody(z.object({ kind: KIND, from: z.string(), to: z.string(), siteId: z.string().optional(), branchId: z.string().optional() }), q);
    this.svc.assert(ctx, p.kind, 'view');
    return this.svc.plot(ctx, p);
  }

  @Post('check-in')
  checkIn(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(z.object({ lat: z.number(), lng: z.number(), address: z.string().optional() }), body);
    return this.svc.checkIn(ctx, p, false);
  }

  @Post('check-out')
  checkOut(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(z.object({ lat: z.number(), lng: z.number(), address: z.string().optional() }), body);
    return this.svc.checkIn(ctx, p, true);
  }

  @Get('me/today')
  me(@Ctx() ctx: RequestCtx) {
    return this.svc.myToday(ctx);
  }
}

@Module({ controllers: [AttendanceController], providers: [AttendanceService], exports: [AttendanceService] })
export class AttendanceModule {}
