import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import type { PermAction } from '@tharai/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { RequestCtx } from './request-ctx';

interface AccessPayload {
  sub: string;
  cid: string;
}
interface RefreshPayload {
  sub: string;
  v: number;
}

const CTX_TTL_MS = 30_000;

@Injectable()
export class AuthService {
  private ctxCache = new Map<string, { ctx: RequestCtx; at: number }>();

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  private get accessSecret() {
    return process.env.JWT_ACCESS_SECRET || 'dev-access-secret';
  }
  private get refreshSecret() {
    return process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret';
  }

  async login(email: string, password: string) {
    // Login happens before tenant is known, so use the raw client (email is unique per company;
    // single-company deployments today — pick the first active match).
    const user = await this.prisma.user.findFirst({
      where: { email: email.trim().toLowerCase(), deletedAt: null, isActive: true },
    });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.issueTokens(user.id, user.companyId, user.tokenVersion);
  }

  async refresh(token: string | undefined) {
    if (!token) throw new UnauthorizedException('No refresh token');
    let payload: RefreshPayload;
    try {
      payload = await this.jwt.verifyAsync<RefreshPayload>(token, { secret: this.refreshSecret });
    } catch {
      throw new UnauthorizedException('Session expired');
    }
    const user = await this.prisma.user.findFirst({ where: { id: payload.sub, deletedAt: null, isActive: true } });
    if (!user || user.tokenVersion !== payload.v) throw new UnauthorizedException('Session revoked');
    return this.issueTokens(user.id, user.companyId, user.tokenVersion);
  }

  async logoutEverywhere(userId: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
    this.invalidate(userId);
  }

  private async issueTokens(userId: string, companyId: string, version: number) {
    const accessToken = await this.jwt.signAsync({ sub: userId, cid: companyId } satisfies AccessPayload, {
      secret: this.accessSecret,
      expiresIn: process.env.JWT_ACCESS_TTL || '15m',
    });
    const refreshToken = await this.jwt.signAsync({ sub: userId, v: version } satisfies RefreshPayload, {
      secret: this.refreshSecret,
      expiresIn: process.env.JWT_REFRESH_TTL || '7d',
    });
    return { accessToken, refreshToken };
  }

  async verifyAccess(token: string): Promise<RequestCtx> {
    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token, { secret: this.accessSecret });
    } catch {
      throw new UnauthorizedException('Token expired');
    }
    return this.loadCtx(payload.sub);
  }

  invalidate(userId?: string) {
    if (userId) this.ctxCache.delete(userId);
    else this.ctxCache.clear();
  }

  async loadCtx(userId: string): Promise<RequestCtx> {
    const hit = this.ctxCache.get(userId);
    if (hit && Date.now() - hit.at < CTX_TTL_MS) return hit.ctx;

    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, isActive: true },
      include: { role: { include: { permissions: true } }, scopes: true, supervisor: { include: { sites: true } } },
    });
    if (!user) throw new UnauthorizedException('User disabled');

    const isAdmin = user.role.isSystem && user.role.name === 'Admin';
    const perms: Record<string, PermAction[]> = {};
    for (const p of user.role.permissions) {
      const acts: PermAction[] = [];
      if (p.canView) acts.push('view');
      if (p.canAdd) acts.push('add');
      if (p.canEdit) acts.push('edit');
      if (p.canDelete) acts.push('delete');
      if (p.canExport) acts.push('export');
      if (p.canApprove) acts.push('approve');
      perms[p.module] = acts;
    }

    const branchIds = user.scopes.filter((s) => s.branchId).map((s) => s.branchId!);
    const siteSet = new Set(user.scopes.filter((s) => s.siteId).map((s) => s.siteId!));
    user.supervisor?.sites.forEach((s) => siteSet.add(s.siteId));
    if (branchIds.length) {
      const sites = await this.prisma.site.findMany({
        where: { companyId: user.companyId, deletedAt: null, zone: { branchId: { in: branchIds } } },
        select: { id: true },
      });
      sites.forEach((s) => siteSet.add(s.id));
    }
    const allSites = isAdmin || (user.role.allSites && siteSet.size === 0 && branchIds.length === 0);

    const ctx: RequestCtx = {
      userId: user.id,
      companyId: user.companyId,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      roleName: user.role.name,
      isAdmin,
      allSites,
      siteIds: [...siteSet],
      branchIds,
      supervisorId: user.supervisor?.id ?? null,
      perms,
    };
    this.ctxCache.set(userId, { ctx, at: Date.now() });
    return ctx;
  }

  static hash(password: string) {
    return bcrypt.hash(password, 10);
  }
}
