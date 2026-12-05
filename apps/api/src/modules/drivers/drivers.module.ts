import { BadRequestException, Body, Controller, Inject, Injectable, Module, OnModuleInit, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { ResourceService } from '../../common/crud/resource.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { dateOnly } from '../../common/serialize';
import { parseBody } from '../../common/validation';
import { SARATHI } from '../../integrations/integrations.module';
import type { SarathiProvider } from '../../integrations/sarathi/sarathi';

@Injectable()
class DriverHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private seq: SequenceService,
  ) {}

  onModuleInit() {
    const seq = this.seq;
    this.hooks.register('drivers', {
      async beforeSave({ ctx }, data, _extras, existing) {
        if (!existing) data.uniqueId = await seq.code(ctx.companyId, 'TF-DRV', 5);
        if (data.licenseNo) data.licenseNo = String(data.licenseNo).toUpperCase().replace(/\s/g, '');
        // the form echoes back the masked value — never overwrite the stored number with it
        if (typeof data.aadhaarNo === 'string' && data.aadhaarNo.includes('X')) delete data.aadhaarNo;
      },
      sanitize(r) {
        // mask Aadhaar in API responses except last 4 digits
        if (r.aadhaarNo) r.aadhaarNo = r.aadhaarNo.replace(/\d(?=\d{4})/g, 'X');
        return r;
      },
      async beforeDelete({ db }, d) {
        const trips = await db.trip.count({ where: { OR: [{ assignedDriverId: d.id }, { operatedDriverId: d.id }] } });
        if (trips) throw new BadRequestException(`Driver has ${trips} trips — deactivate instead of deleting`);
      },
    });
  }
}

const SARATHI_TO_DRIVER = [
  'fullName', 'fatherOrMotherName', 'gender', 'bloodGroup', 'permanentAddress', 'licenseRtoCode', 'licenseRtoName', 'licenseState',
  'licenseTrIssue', 'licenseTrExpiry', 'licenseNtIssue', 'licenseNtExpiry', 'badgeNo', 'badgeExpiry',
] as const;
const DATE_KEYS = new Set(['licenseTrIssue', 'licenseTrExpiry', 'licenseNtIssue', 'licenseNtExpiry', 'badgeExpiry']);

@Controller('drivers')
class DriversController {
  constructor(
    @Inject(SARATHI) private sarathi: SarathiProvider,
    private prisma: PrismaService,
    private resources: ResourceService,
  ) {}

  /** "Fetch Driver Details" (License No + DOB) on Add Driver */
  @Post('fetch-details')
  @Can('drivers', 'add')
  async fetch(@Body() body: unknown) {
    const { licenseNo, dob } = parseBody(z.object({ licenseNo: z.string().min(8), dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), body);
    const d = await this.sarathi.fetch(licenseNo, dob);
    if (!d) throw new BadRequestException('No licence found for this number and date of birth');
    return { provider: this.sarathi.name, details: d };
  }

  /** "Auto Verify" — refresh licence/badge data from Sarathi for one driver */
  @Post(':id/verify')
  @Can('drivers', 'edit')
  async verify(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const drv = await db.driver.findFirst({ where: { id } });
    if (!drv) throw new BadRequestException('Driver not found');
    if (!drv.licenseNo || !drv.dob) throw new BadRequestException('Licence number and date of birth are needed to verify');
    const d = await this.sarathi.fetch(drv.licenseNo, drv.dob.toISOString().slice(0, 10));
    if (!d) throw new BadRequestException('Licence could not be verified');
    const data: any = { isVerified: d.status === 'ACTIVE', lastVerifiedAt: new Date() };
    for (const k of SARATHI_TO_DRIVER) {
      if (k === 'fullName' || k === 'gender') continue; // never overwrite identity fields silently
      const v = (d as any)[k];
      if (v) data[k] = DATE_KEYS.has(k) ? dateOnly(v) : v;
    }
    await db.driver.update({ where: { id }, data });
    return { status: d.status, driver: await this.resources.get('drivers', ctx, id) };
  }

  /** Toggle "Auto Renew" (documents renewed automatically through verification job) */
  @Post(':id/auto-renew')
  @Can('drivers', 'edit')
  async autoRenew(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const { enabled } = parseBody(z.object({ enabled: z.boolean() }), body);
    await this.prisma.forTenant(ctx).driver.update({ where: { id }, data: { autoRenew: enabled } });
    return { ok: true, enabled };
  }
}

@Module({ controllers: [DriversController], providers: [DriverHooks] })
export class DriversModule {}
