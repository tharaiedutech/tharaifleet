import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { permissionKeyFor, RESOURCES, type PermAction } from '@tharai/shared';
import { AuthService } from './auth.service';
import { IS_PUBLIC, PERMISSION } from './decorators';
import { can } from './request-ctx';

/** Global guard: JWT → request.ctx, then @Can(...) permission check. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    // tokens are accepted only in the Authorization header (never in URLs, which end up in logs/history)
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Login required');
    req.ctx = await this.auth.verifyAccess(token);

    const perm = this.reflector.getAllAndOverride<{ module: string | null; action: PermAction }>(PERMISSION, targets);
    if (!perm) return true; // authenticated-only endpoint

    let module = perm.module;
    if (module === null) {
      const def = RESOURCES[req.params.resource];
      if (!def) throw new NotFoundException(`Unknown resource "${req.params.resource}"`);
      module = def.module;
    }
    module = permissionKeyFor(module);
    if (!can(req.ctx, module, perm.action)) {
      throw new ForbiddenException(`You do not have "${perm.action}" permission on ${module}`);
    }
    return true;
  }
}
