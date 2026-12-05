import { Prisma } from '@prisma/client';

/** Decimal → number, BigInt → string, recursively. Dates are left for JSON (ISO). */
export function plain<T>(value: T): T {
  return walk(value) as T;
}

function walk(v: any): any {
  if (v === null || v === undefined) return v;
  if (v instanceof Prisma.Decimal) return v.toNumber();
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Date) return v;
  if (Buffer.isBuffer(v)) return v;
  if (Array.isArray(v)) return v.map(walk);
  if (typeof v === 'object') {
    const out: any = {};
    for (const k of Object.keys(v)) out[k] = walk(v[k]);
    return out;
  }
  return v;
}

/** "YYYY-MM-DD" → Date at UTC midnight (Postgres DATE) */
export function dateOnly(s: string | null | undefined): Date | null {
  if (!s) return null;
  return new Date(s.slice(0, 10) + 'T00:00:00.000Z');
}

/** Start/end of an IST calendar day as UTC instants (for timestamp columns) */
export function istDayStart(s: string): Date {
  return new Date(s.slice(0, 10) + 'T00:00:00.000+05:30');
}
export function istDayEnd(s: string): Date {
  return new Date(s.slice(0, 10) + 'T23:59:59.999+05:30');
}
