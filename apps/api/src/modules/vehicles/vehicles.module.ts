import { BadRequestException, Body, Controller, Get, Inject, Injectable, Module, OnModuleInit, Post, Query } from '@nestjs/common';
import { ageYears, formatVehicleNo, isValidVehicleNo, normalizeVehicleNo } from '@tharai/shared';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseBody } from '../../common/validation';
import type { EChallanProvider } from '../../integrations/echallan/echallan';
import { ECHALLAN, VAHAN } from '../../integrations/integrations.module';
import type { VahanProvider } from '../../integrations/vahan/vahan';

@Injectable()
class VehicleHooks implements OnModuleInit {
  constructor(private hooks: HooksRegistry) {}

  onModuleInit() {
    this.hooks.register('vehicles', {
      include: { permits: { select: { name: true, expiryDate: true } } },
      beforeSave(_h, data) {
        if (data.enrolledDate === null) delete data.enrolledDate; // NOT NULL column — keep stored date
      },
      decorate(rows) {
        for (const r of rows) {
          r.age = ageYears(r.registrationDate);
          r.otherPermits = (r.permits ?? []).map((p: any) => p.name).join(', ');
        }
      },
      async beforeDelete({ db }, v) {
        const trips = await db.trip.count({ where: { OR: [{ assignedVehicleId: v.id }, { operatedVehicleId: v.id }] } });
        if (trips) throw new BadRequestException(`Vehicle has ${trips} trips — deactivate it instead of deleting`);
      },
    });

    this.hooks.register('challans', {
      async beforeSave({ db }, data) {
        // link to the fleet vehicle when the number matches
        if (data.vehicleRegNo && !data.vehicleId) {
          const v = await db.vehicle.findFirst({ where: { regNo: data.vehicleRegNo }, select: { id: true } });
          if (v) data.vehicleId = v.id;
        }
      },
    });
  }
}

@Controller('vehicles')
class VehiclesController {
  constructor(
    @Inject(VAHAN) private vahan: VahanProvider,
    @Inject(ECHALLAN) private echallan: EChallanProvider,
    private prisma: PrismaService,
  ) {}

  /** "Fetch Vehicle Details" on the Add Vehicle form */
  @Get('fetch-details')
  @Can('vehicles', 'add')
  async fetchDetails(@Query('regNo') regNo: string) {
    if (!regNo || !isValidVehicleNo(regNo)) throw new BadRequestException('Enter a valid registration number, e.g. TN 87 J 4497');
    const details = await this.vahan.fetch(regNo);
    if (!details) throw new BadRequestException('No RC details found for this number');
    return { provider: this.vahan.name, details: { ...details, regNo: formatVehicleNo(regNo) } };
  }

  /** Vehicle verification on the Traffic Fines page */
  @Post('challans/verify')
  @Can('challans', 'view')
  verify(@Body() body: unknown) {
    const { by, value } = parseBody(z.object({ by: z.enum(['regNo', 'chassisNo', 'engineNo']), value: z.string().min(4) }), body);
    return this.echallan.verify(by, by === 'regNo' ? normalizeVehicleNo(value) : value);
  }

  /** "Sync Challans" — pull from e-challan source for one or all active vehicles, upsert by challan no */
  @Post('challans/sync')
  @Can('challans', 'add')
  async sync(@Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const { vehicleId } = parseBody(z.object({ vehicleId: z.string().optional() }), body);
    const db = this.prisma.forTenant(ctx);
    const vehicles = await db.vehicle.findMany({
      where: { isActive: true, ...(vehicleId ? { id: vehicleId } : {}), ...(ctx.allSites ? {} : { siteId: { in: ctx.siteIds } }) },
      select: { id: true, regNo: true },
    });
    let created = 0;
    let updated = 0;
    for (const v of vehicles) {
      for (const c of await this.echallan.fetchChallans(v.regNo)) {
        const existing = await db.trafficChallan.findFirst({ where: { challanNo: c.challanNo } });
        const data = {
          vehicleId: v.id,
          vehicleRegNo: v.regNo,
          challanDate: new Date(c.challanDate),
          violator: c.violator,
          dlOrRc: c.dlOrRc,
          status: c.status,
          amount: c.amount,
          offence: c.offence,
          location: c.location,
          source: 'AUTO' as const,
          rawPayload: (c.raw ?? c) as any,
        };
        if (existing) {
          await db.trafficChallan.update({ where: { id: existing.id }, data });
          updated++;
        } else {
          await db.trafficChallan.create({ data: { ...data, challanNo: c.challanNo, companyId: ctx.companyId } });
          created++;
        }
      }
    }
    return { provider: this.echallan.name, vehiclesChecked: vehicles.length, created, updated };
  }
}

@Module({ controllers: [VehiclesController], providers: [VehicleHooks] })
export class VehiclesModule {}
