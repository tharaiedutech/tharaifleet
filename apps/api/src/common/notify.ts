import type { PrismaClient } from '@prisma/client';

export interface NotifyInput {
  title: string;
  body?: string;
  link?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  group?: any;
  ruleKey?: string;
  entityType?: string;
  entityId?: string;
  /** prevents the same alert twice (unique per company) */
  dedupeKey?: string;
}

/**
 * In-app notification (bell). userIds = null → broadcast to everyone in the company.
 * Returns created notifications (skips ones whose dedupeKey already exists).
 */
export async function notify(prisma: PrismaClient, companyId: string, userIds: string[] | null, n: NotifyInput) {
  const targets = userIds === null ? [null] : [...new Set(userIds)];
  const out = [];
  for (const userId of targets) {
    const dedupeKey = n.dedupeKey ? `${n.dedupeKey}${userId ? ':' + userId : ''}` : undefined;
    if (dedupeKey && (await prisma.notification.findFirst({ where: { companyId, dedupeKey } }))) continue;
    out.push(
      await prisma.notification.create({
        data: { companyId, userId, title: n.title, body: n.body, link: n.link, severity: n.severity ?? 'MEDIUM', group: n.group, ruleKey: n.ruleKey, entityType: n.entityType, entityId: n.entityId, dedupeKey },
      }),
    );
  }
  return out;
}
