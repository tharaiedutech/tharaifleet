import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { APP_NAME, APP_VERSION, MENU } from '@tharai/shared';
import { PrismaService } from '../prisma/prisma.service';
import { parseBody } from '../validation';
import { AuthService } from './auth.service';
import { Ctx, Public } from './decorators';
import type { RequestCtx } from './request-ctx';

const REFRESH_COOKIE = 'tf_refresh';
const cookieOpts = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api/v1/auth',
  maxAge: 7 * 24 * 3600 * 1000,
};

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private prisma: PrismaService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { email, password } = parseBody(z.object({ email: z.string().email(), password: z.string().min(1) }), body);
    const { accessToken, refreshToken } = await this.auth.login(email, password);
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
    return { accessToken };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { accessToken, refreshToken } = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE]);
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
    return { accessToken };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(REFRESH_COOKIE, { path: cookieOpts.path });
    return { ok: true };
  }

  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(@Ctx() ctx: RequestCtx, @Res({ passthrough: true }) res: Response) {
    await this.auth.logoutEverywhere(ctx.userId);
    res.clearCookie(REFRESH_COOKIE, { path: cookieOpts.path });
    return { ok: true };
  }

  /** Current user, permissions and company — drives the web menu and <Can> checks */
  @Get('me')
  async me(@Ctx() ctx: RequestCtx) {
    const company = await this.prisma.company.findUnique({ where: { id: ctx.companyId } });
    return {
      user: { id: ctx.userId, name: ctx.name, email: ctx.email, role: ctx.roleName, isAdmin: ctx.isAdmin, supervisorId: ctx.supervisorId },
      company: company && { id: company.id, name: company.name, logoKey: company.logoKey },
      perms: ctx.isAdmin ? 'ALL' : ctx.perms,
      scope: { allSites: ctx.allSites, siteIds: ctx.siteIds, branchIds: ctx.branchIds },
      app: { name: APP_NAME, version: APP_VERSION },
      menu: MENU,
    };
  }
}
