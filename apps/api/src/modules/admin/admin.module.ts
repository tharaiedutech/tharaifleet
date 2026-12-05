import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Put, Query } from '@nestjs/common';
import { ALL_MODULE_KEYS, MENU } from '@tharai/shared';
import { z } from 'zod';
import { AuthService } from '../../common/auth/auth.service';
import { Can, Ctx } from '../../common/auth/decorators';
import type { RequestCtx } from '../../common/auth/request-ctx';
import { HooksRegistry } from '../../common/crud/hooks';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseBody } from '../../common/validation';

@Injectable()
class AdminHooks implements OnModuleInit {
  constructor(
    private hooks: HooksRegistry,
    private auth: AuthService,
    private prisma: PrismaService,
  ) {}

  onModuleInit() {
    const auth = this.auth;

    // ───── Users ─────
    const syncScopes = async (db: any, userId: string, extras: Record<string, any>) => {
      if (!('siteIds' in extras) && !('branchIds' in extras)) return;
      await db.userScope.deleteMany({ where: { userId } });
      const rows = [
        ...((extras.branchIds as string[]) ?? []).map((branchId) => ({ userId, branchId })),
        ...((extras.siteIds as string[]) ?? []).map((siteId) => ({ userId, siteId })),
      ];
      if (rows.length) await db.userScope.createMany({ data: rows });
    };

    this.hooks.register('users', {
      include: { scopes: true },
      async beforeSave({ db }, data, extras, existing) {
        if (data.email) data.email = String(data.email).toLowerCase();
        if (extras.password) {
          data.passwordHash = await AuthService.hash(extras.password);
          if (existing) data.tokenVersion = { increment: 1 }; // sign out other sessions
        } else if (!existing) {
          throw new BadRequestException({ message: 'Password is required for a new user', errors: { password: 'Password is required' } });
        }
        if (data.roleId) {
          const role = await db.role.findFirst({ where: { id: data.roleId } });
          if (!role) throw new BadRequestException('Unknown role');
        }
      },
      async afterSave({ db }, row, extras) {
        await syncScopes(db, row.id, extras);
        auth.invalidate(row.id);
      },
      decorate(rows) {
        for (const r of rows) {
          r.siteIds = (r.scopes ?? []).filter((s: any) => s.siteId).map((s: any) => s.siteId);
          r.branchIds = (r.scopes ?? []).filter((s: any) => s.branchId).map((s: any) => s.branchId);
          delete r.scopes;
        }
      },
      async beforeDelete({ ctx }, u) {
        if (u.id === ctx.userId) throw new BadRequestException('You cannot delete your own account');
      },
      onActiveChange(_h, u) {
        auth.invalidate(u.id);
      },
    });

    // ───── Roles ─────
    this.hooks.register('roles', {
      include: { _count: { select: { users: { where: { deletedAt: null } } } } },
      decorate(rows) {
        for (const r of rows) {
          r.userCount = r._count?.users ?? 0;
          delete r._count;
        }
      },
      beforeSave(_h, data, _x, existing) {
        if (existing?.isSystem && data.name && data.name !== existing.name) throw new BadRequestException('System roles cannot be renamed');
        auth.invalidate();
      },
      async beforeDelete({ db }, r) {
        if (r.isSystem) throw new BadRequestException('System roles cannot be deleted');
        if (await db.user.count({ where: { roleId: r.id } })) throw new BadRequestException('Role is assigned to users');
      },
    });

    // ───── Supervisors (each one owns a login User with the Supervisor role) ─────
    const prisma = this.prisma;
    this.hooks.register('supervisors', {
      include: { sites: { include: { site: { select: { id: true, name: true } } } } },
      async beforeSave({ db, ctx }, data, extras, existing) {
        if (data.email) data.email = String(data.email).toLowerCase();
        if (!existing) {
          if (!extras.siteIds?.length) throw new BadRequestException({ message: 'Select at least one site', errors: { siteIds: 'Select at least one site' } });
          if (!extras.password) throw new BadRequestException({ message: 'Password is required', errors: { password: 'Password is required' } });
          const role = await db.role.findFirst({ where: { name: 'Supervisor' } });
          if (!role) throw new BadRequestException('Create a "Supervisor" role first');
          const user = await db.user.create({
            data: {
              companyId: ctx.companyId,
              name: data.name,
              email: data.email,
              phone: data.phone,
              dob: data.dob,
              roleId: role.id,
              passwordHash: await AuthService.hash(extras.password),
            },
          });
          data.userId = user.id;
        } else {
          const u: any = {};
          for (const k of ['name', 'email', 'phone', 'dob']) if (k in data) u[k] = data[k];
          if (extras.password) {
            u.passwordHash = await AuthService.hash(extras.password);
            u.tokenVersion = { increment: 1 };
          }
          if (Object.keys(u).length) await db.user.update({ where: { id: existing.userId }, data: u });
        }
      },
      async afterSave(_h, row, extras) {
        if (extras.siteIds) {
          await prisma.supervisorSite.deleteMany({ where: { supervisorId: row.id } });
          await prisma.supervisorSite.createMany({ data: (extras.siteIds as string[]).map((siteId) => ({ supervisorId: row.id, siteId })) });
        }
        auth.invalidate(row.userId);
      },
      async onActiveChange({ db }, s, active) {
        await db.user.update({ where: { id: s.userId }, data: { isActive: active } });
        auth.invalidate(s.userId);
      },
      async beforeDelete({ db }, s) {
        const u = await db.user.findFirst({ where: { id: s.userId } });
        // free the login email so a new account can use it
        if (u) await db.user.update({ where: { id: u.id }, data: { deletedAt: new Date(), isActive: false, email: `${u.email}~del~${Date.now().toString(36)}` } });
      },
      decorate(rows) {
        for (const r of rows) {
          r.siteIds = (r.sites ?? []).map((s: any) => s.siteId);
          r.siteNames = (r.sites ?? []).map((s: any) => s.site?.name).join(', ');
          delete r.sites;
        }
      },
      extraWhere(q, { ctx }) {
        if (q.siteId) return { sites: { some: { siteId: q.siteId } } };
        if (!ctx.allSites) return { sites: { some: { siteId: { in: ctx.siteIds } } } };
        return undefined;
      },
    });
  }
}

const PermRow = z.object({
  module: z.string().refine((m) => ALL_MODULE_KEYS.includes(m), 'Unknown module'),
  canView: z.boolean(),
  canAdd: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canExport: z.boolean(),
  canApprove: z.boolean(),
});

@Controller()
class AdminController {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
  ) {}

  /** Permission matrix for the role editor */
  @Get('roles/:id/permissions')
  @Can('roles', 'view')
  async getPermissions(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const role = await db.role.findFirst({ where: { id }, include: { permissions: true } });
    if (!role) throw new NotFoundException('Role not found');
    const byModule = new Map(role.permissions.map((p) => [p.module, p]));
    return {
      role: { id: role.id, name: role.name, isSystem: role.isSystem, allSites: role.allSites },
      menu: MENU,
      rows: ALL_MODULE_KEYS.filter((k) => !k.endsWith('.inactive')).map((module) => {
        const p = byModule.get(module);
        return {
          module,
          canView: p?.canView ?? false,
          canAdd: p?.canAdd ?? false,
          canEdit: p?.canEdit ?? false,
          canDelete: p?.canDelete ?? false,
          canExport: p?.canExport ?? false,
          canApprove: p?.canApprove ?? false,
        };
      }),
    };
  }

  @Put('roles/:id/permissions')
  @Can('roles', 'edit')
  async setPermissions(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Body() body: unknown) {
    const { rows } = parseBody(z.object({ rows: z.array(PermRow) }), body);
    const db = this.prisma.forTenant(ctx);
    const role = await db.role.findFirst({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem && role.name === 'Admin') throw new BadRequestException('Admin always has full access');
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      this.prisma.rolePermission.createMany({
        data: rows.filter((r) => r.canView || r.canAdd || r.canEdit || r.canDelete || r.canExport || r.canApprove).map((r) => ({ ...r, roleId: id })),
      }),
    ]);
    this.auth.invalidate();
    return { ok: true };
  }

  /** Dropdown values for one or more MasterValue groups: /meta/options?groups=BRAND,SHIFT */
  @Get('meta/options')
  async options(@Ctx() ctx: RequestCtx, @Query('groups') groups: string) {
    const list = (groups || '').split(',').filter(Boolean);
    const rows = await this.prisma.forTenant(ctx).masterValue.findMany({
      where: { group: { in: list }, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
    });
    const out: Record<string, { value: string; label: string }[]> = Object.fromEntries(list.map((g) => [g, []]));
    for (const r of rows) out[r.group].push({ value: r.value, label: r.value });
    return out;
  }
}

@Module({ controllers: [AdminController], providers: [AdminHooks] })
export class AdminModule {}
