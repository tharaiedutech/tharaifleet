import type { PermAction } from '@tharai/shared';

export interface RequestCtx {
  userId: string;
  companyId: string;
  name: string;
  email: string;
  roleId: string;
  roleName: string;
  isAdmin: boolean;
  /** true = no site/branch data scoping */
  allSites: boolean;
  /** effective sites this user may see (explicit sites + sites under scoped branches) */
  siteIds: string[];
  branchIds: string[];
  supervisorId: string | null;
  perms: Record<string, PermAction[]>;
}

export function can(ctx: RequestCtx, module: string, action: PermAction): boolean {
  if (ctx.isAdmin) return true;
  return ctx.perms[module]?.includes(action) ?? false;
}
