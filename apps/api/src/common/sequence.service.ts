import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

/** Human-readable running numbers per company, e.g. DRV-0007, TF-DRV-0007 */
@Injectable()
export class SequenceService {
  constructor(private prisma: PrismaService) {}

  async next(companyId: string, key: string): Promise<number> {
    const row = await this.prisma.sequence.upsert({
      where: { companyId_key: { companyId, key } },
      create: { companyId, key, next: 2 },
      update: { next: { increment: 1 } },
    });
    return row.next - 1;
  }

  async code(companyId: string, prefix: string, width = 4): Promise<string> {
    const n = await this.next(companyId, prefix);
    return `${prefix}-${String(n).padStart(width, '0')}`;
  }
}
