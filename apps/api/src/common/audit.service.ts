import { Injectable, Logger } from '@nestjs/common';
import type { RequestCtx } from './auth/request-ctx';
import { PrismaService } from './prisma/prisma.service';
import { plain } from './serialize';

@Injectable()
export class AuditService {
  private log = new Logger('Audit');
  constructor(private prisma: PrismaService) {}

  /** Fire-and-forget; audit failures must never break the user's action. */
  record(ctx: RequestCtx, action: string, entityType: string, entityId: string | null, before?: unknown, after?: unknown) {
    const strip = (o: any) => {
      if (!o) return undefined;
      const { passwordHash, ...rest } = plain(o) as any;
      return JSON.parse(JSON.stringify(rest));
    };
    this.prisma.auditLog
      .create({
        data: { companyId: ctx.companyId, userId: ctx.userId, action, entityType, entityId, before: strip(before), after: strip(after) },
      })
      .catch((e) => this.log.warn(`audit write failed: ${e.message}`));
  }
}
