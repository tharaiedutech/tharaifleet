import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, Injectable, Logger, Module, NotFoundException, OnModuleDestroy, OnModuleInit, Param, Post, Query } from '@nestjs/common';
import { formatVehicleNo, todayIST } from '@tharai/shared';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { Can, Ctx, Public } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { GPS_ADAPTERS, km, trackKm, type RawPosition } from '../../integrations/gps/adapters';

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
export const ONLINE_MINUTES = 10;

/** GPS KM for a vehicle over a time window (used when a trip ends) */
export async function gpsKmFor(prisma: PrismaService, companyId: string, vehicleId: string, from: Date, to: Date) {
  const pts = await prisma.gpsPosition.findMany({
    where: { companyId, vehicleId, recordedAt: { gte: from, lte: to } },
    orderBy: { recordedAt: 'asc' },
    select: { lat: true, lng: true, recordedAt: true, speedKmph: true },
    take: 20000,
  });
  if (pts.length < 2) return null;
  return trackKm(pts.map((p) => ({ lat: n(p.lat), lng: n(p.lng), t: p.recordedAt.getTime(), speed: p.speedKmph === null ? null : n(p.speedKmph) })));
}

@Injectable()
export class GpsService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('GPS');
  private timer?: NodeJS.Timeout;
  /** simulator state per device: angle on its loop */
  private sim = new Map<string, { angle: number; radiusKm: number; odo: number }>();

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    if ((process.env.GPS_SIMULATOR ?? 'on') !== 'off') {
      this.timer = setInterval(() => this.simulate().catch((e) => this.log.warn(`simulator: ${e.message}`)), 30_000);
      setTimeout(() => this.simulate().catch(() => undefined), 3000);
    }
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Store positions for a vendor's devices; returns counts */
  async ingest(companyId: string, vendorId: string | null, raw: RawPosition[]) {
    if (!raw.length) return { accepted: 0, unknownImei: [] as string[] };
    const imeis = [...new Set(raw.map((r) => r.imei))];
    const devices = await this.prisma.gpsDevice.findMany({ where: { companyId, deletedAt: null, isActive: true, imei: { in: imeis }, ...(vendorId ? { vendorId } : {}) } });
    const byImei = new Map(devices.map((d) => [d.imei, d]));
    const rows = raw.filter((r) => byImei.has(r.imei));
    if (rows.length) {
      await this.prisma.gpsPosition.createMany({
        data: rows.map((r) => {
          const d = byImei.get(r.imei)!;
          return { companyId, deviceId: d.id, vehicleId: d.vehicleId, source: 'DEVICE', recordedAt: r.recordedAt, lat: r.lat, lng: r.lng, speedKmph: r.speedKmph, heading: r.heading, ignition: r.ignition, odometer: r.odometer };
        }),
      });
      // latest point per device
      const latest = new Map<string, RawPosition>();
      for (const r of rows) if (!latest.has(r.imei) || latest.get(r.imei)!.recordedAt < r.recordedAt) latest.set(r.imei, r);
      for (const [imei, r] of latest) {
        const d = byImei.get(imei)!;
        if (d.lastSeenAt && d.lastSeenAt > r.recordedAt) continue;
        await this.prisma.gpsDevice.update({ where: { id: d.id }, data: { lastSeenAt: r.recordedAt, lastLat: r.lat, lastLng: r.lng, lastSpeed: r.speedKmph ?? null } });
      }
    }
    return { accepted: rows.length, unknownImei: imeis.filter((i) => !byImei.has(i)) };
  }

  /** ⚠ DEMO: devices of "simulator" vendors drive a loop around their vehicle's site */
  async simulate() {
    const vendors = await this.prisma.gpsVendor.findMany({ where: { adapterKey: 'simulator', isActive: true, deletedAt: null } });
    for (const v of vendors) {
      const devices = await this.prisma.gpsDevice.findMany({
        where: { vendorId: v.id, isActive: true, deletedAt: null, vehicleId: { not: null } },
        include: { vehicle: { select: { site: { select: { lat: true, lng: true } }, currentOdometer: true } } },
        orderBy: { imei: 'asc' },
      });
      const now = new Date();
      const raw: RawPosition[] = [];
      devices.forEach((d, i) => {
        if (i % 7 === 6) return; // a few devices stay offline, like real fleets
        const site = d.vehicle?.site;
        if (!site?.lat || !site?.lng) return;
        let s = this.sim.get(d.id);
        if (!s) {
          s = { angle: (i * 47) % 360, radiusKm: 4 + (i % 5) * 2, odo: n(d.vehicle?.currentOdometer) };
          this.sim.set(d.id, s);
        }
        const parked = i % 5 === 4;
        const speed = parked ? 0 : 28 + ((i * 13) % 18);
        const stepKm = (speed * 30) / 3600;
        s.angle = (s.angle + (stepKm / (2 * Math.PI * s.radiusKm)) * 360) % 360;
        s.odo += stepKm;
        const rad = (s.angle * Math.PI) / 180;
        const lat = n(site.lat) + (s.radiusKm / 111) * Math.sin(rad);
        const lng = n(site.lng) + (s.radiusKm / (111 * Math.cos((n(site.lat) * Math.PI) / 180))) * Math.cos(rad);
        raw.push({ imei: d.imei, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, recordedAt: now, speedKmph: speed, heading: (s.angle + 90) % 360, ignition: !parked, odometer: Math.round(s.odo) });
      });
      if (raw.length) await this.ingest(v.companyId, v.id, raw);
    }
  }
}

@Injectable()
class GpsHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}
  onModuleInit() {
    this.hooks.register('gps-vendors', {
      beforeSave(_h, data, _x, existing) {
        const cfg = (existing?.adapterConfig ?? {}) as Record<string, unknown>;
        if (!cfg.token) data.adapterConfig = { ...cfg, token: randomBytes(18).toString('base64url') };
        if (data.adapterKey && data.adapterKey !== 'none' && !GPS_ADAPTERS[data.adapterKey]) throw new BadRequestException('Unknown adapter');
      },
      decorate(rows) {
        for (const r of rows) {
          r.feedUrl = r.adapterKey === 'generic-json' ? `/api/v1/gps/ingest/${r.id}` : null;
          r.feedToken = (r.adapterConfig as any)?.token ?? null;
          delete r.adapterConfig;
        }
      },
    });
    this.hooks.register('gps-devices', {
      async beforeSave({ db }, data, _x, existing) {
        if (data.vehicleId) {
          const other = await db.gpsDevice.findFirst({ where: { vehicleId: data.vehicleId, isActive: true, ...(existing ? { id: { not: existing.id } } : {}) } });
          if (other) throw new BadRequestException({ message: `Vehicle already has GPS device ${other.imei}`, errors: { vehicleId: 'Already has a device' } });
        }
      },
      decorate(rows) {
        const cut = Date.now() - ONLINE_MINUTES * 60000;
        for (const r of rows) r.online = r.lastSeenAt && new Date(r.lastSeenAt).getTime() >= cut ? 'Online' : 'Offline';
      },
    });
  }
}

@Controller('gps')
class GpsController {
  constructor(
    private prisma: PrismaService,
    private svc: GpsService,
  ) {}

  /** Vendor push endpoint (no user login — authenticated by the vendor's feed token) */
  @Public()
  @Post('ingest/:vendorId')
  async ingest(@Param('vendorId') vendorId: string, @Headers('x-feed-token') headerToken: string | undefined, @Query('token') queryToken: string | undefined, @Body() body: unknown) {
    const vendor = await this.prisma.gpsVendor.findFirst({ where: { id: vendorId, deletedAt: null, isActive: true } });
    const token = (vendor?.adapterConfig as any)?.token;
    if (!vendor || !token || (headerToken ?? queryToken) !== token) throw new ForbiddenException('Invalid feed token');
    const adapter = GPS_ADAPTERS[vendor.adapterKey ?? ''];
    if (!adapter?.parsePush) throw new BadRequestException(`Vendor adapter "${vendor.adapterKey}" does not accept push data`);
    const raw = adapter.parsePush(body);
    if (raw.length > 5000) throw new BadRequestException('Send at most 5,000 positions per request');
    return this.svc.ingest(vendor.companyId, vendor.id, raw);
  }

  /** Position from a phone (supervisor / driver riding a vehicle) */
  @Post('mobile')
  @Can('trips', 'edit')
  async mobile(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const p = parseBody(z.object({ vehicleId: z.string(), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), speed: z.number().min(0).optional() }), body);
    const v = await this.prisma.forTenant(ctx).vehicle.findFirst({ where: { id: p.vehicleId, ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) } });
    if (!v) throw new NotFoundException('Vehicle not found');
    await this.prisma.gpsPosition.create({ data: { companyId: ctx.companyId, vehicleId: v.id, source: 'MOBILE', recordedAt: new Date(), lat: p.lat, lng: p.lng, speedKmph: p.speed } });
    return { ok: true };
  }

  /** Live Tracking: every active device with last position, today's driver and nearest site */
  @Get('live')
  @Can('live-tracking', 'view')
  async live(@Ctx() ctx: RequestCtx) {
    const db = this.prisma.forTenant(ctx);
    const scope = ctx.allSites ? {} : { vehicle: { siteId: { in: ctx.siteIds } } };
    const [devices, sites, trips] = await Promise.all([
      db.gpsDevice.findMany({ where: { isActive: true, vehicleId: { not: null }, ...scope }, include: { vehicle: { select: { id: true, regNo: true, vehicleType: true, siteId: true } }, vendor: { select: { name: true } } } }),
      db.site.findMany({ where: { lat: { not: null } }, select: { id: true, name: true, lat: true, lng: true } }),
      db.trip.findMany({
        where: { tripDate: dateOnly(todayIST())!, status: { in: ['STARTED', 'ENDED', 'SCHEDULED'] } },
        include: { operatedDriver: { select: { fullName: true, mobile: true } } },
        orderBy: { scheduledStart: 'desc' },
      }),
    ]);
    const cut = Date.now() - ONLINE_MINUTES * 60000;
    return devices
      .map((d) => {
        const lat = d.lastLat === null ? null : n(d.lastLat);
        const lng = d.lastLng === null ? null : n(d.lastLng);
        const near = lat !== null && lng !== null ? sites.map((s) => ({ s, d: km(lat, lng, n(s.lat), n(s.lng)) })).sort((a, b) => a.d - b.d)[0] : undefined;
        const t = trips.find((x) => x.operatedVehicleId === d.vehicleId && x.status === 'STARTED') ?? trips.find((x) => x.operatedVehicleId === d.vehicleId && x.operatedDriver);
        return {
          deviceId: d.id, vehicleId: d.vehicle!.id, vehicle: formatVehicleNo(d.vehicle!.regNo), vehicleType: d.vehicle!.vehicleType, vendor: d.vendor.name, imei: d.imei,
          online: !!d.lastSeenAt && d.lastSeenAt.getTime() >= cut, lastSeenAt: d.lastSeenAt, lat, lng, speed: d.lastSpeed === null ? null : n(d.lastSpeed),
          driver: t?.operatedDriver?.fullName ?? null, phone: t?.operatedDriver?.mobile ?? null, trip: t ? { tripNo: t.tripNo, route: t.routeName, status: t.status } : null,
          location: near ? `${near.d < 1 ? 'At' : `${near.d.toFixed(1)} km from`} ${near.s.name}` : null,
        };
      })
      .sort((a, b) => Number(b.online) - Number(a.online) || a.vehicle.localeCompare(b.vehicle));
  }

  /** Breadcrumb trail for a vehicle (default: last 2 hours) */
  @Get('track')
  @Can('live-tracking', 'view')
  async track(@Ctx() ctx: RequestCtx, @Query('vehicleId') vehicleId: string, @Query('from') from?: string, @Query('to') to?: string) {
    if (!vehicleId) throw new BadRequestException('vehicleId required');
    const v = await this.prisma.forTenant(ctx).vehicle.findFirst({ where: { id: vehicleId, ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) } });
    if (!v) throw new NotFoundException('Vehicle not found');
    const toD = to ? new Date(to) : new Date();
    const fromD = from ? new Date(from) : new Date(toD.getTime() - 2 * 3600000);
    const pts = await this.prisma.gpsPosition.findMany({ where: { companyId: ctx.companyId, vehicleId, recordedAt: { gte: fromD, lte: toD } }, orderBy: { recordedAt: 'asc' }, take: 5000, select: { lat: true, lng: true, recordedAt: true, speedKmph: true } });
    const points = pts.map((p) => ({ lat: n(p.lat), lng: n(p.lng), t: p.recordedAt.getTime(), speed: p.speedKmph === null ? null : n(p.speedKmph) }));
    return { points: points.map((p) => [p.lat, p.lng, p.t, p.speed]), km: trackKm(points) };
  }

  /** Recompute GPS KM for a finished trip from stored positions */
  @Post('trips/:id/recompute')
  @Can('trips', 'edit')
  async recompute(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const t = await db.trip.findFirst({ where: { id } });
    if (!t?.operatedVehicleId || !t.actualStart || !t.actualEnd) throw new BadRequestException('Trip needs a vehicle and actual start/end times');
    const k = await gpsKmFor(this.prisma, ctx.companyId, t.operatedVehicleId, t.actualStart, t.actualEnd);
    if (k === null) throw new BadRequestException('No GPS positions recorded during this trip');
    await db.trip.update({ where: { id }, data: { gpsKm: k } });
    return { gpsKm: k };
  }

  /** Adapters available for vendors */
  @Get('adapters')
  @Can('gps.vendors', 'view')
  adapters() {
    return Object.values(GPS_ADAPTERS).map((a) => ({ key: a.key, label: a.label, push: !!a.parsePush }));
  }
}

@Module({ controllers: [GpsController], providers: [GpsService, GpsHooks], exports: [GpsService] })
export class GpsModule {}
