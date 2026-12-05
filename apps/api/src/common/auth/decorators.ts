import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermAction } from '@tharai/shared';
import type { RequestCtx } from './request-ctx';

export const IS_PUBLIC = 'isPublic';
/** Skip JWT auth */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const PERMISSION = 'permission';
/**
 * Require a permission. module = null → resolved from the :resource route param
 * (generic CRUD controller).
 */
export const Can = (module: string | null, action: PermAction) => SetMetadata(PERMISSION, { module, action });

export const Ctx = createParamDecorator((_: unknown, context: ExecutionContext): RequestCtx => {
  return context.switchToHttp().getRequest().ctx;
});
