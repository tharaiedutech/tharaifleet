import { BadRequestException } from '@nestjs/common';
import type { ZodTypeAny, z } from 'zod';

/** Validate with zod → 400 with { message, errors: {field: msg} } */
export function parseBody<T extends ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const errors: Record<string, string> = {};
    for (const i of r.error.issues) errors[i.path.join('.') || '_'] = i.message;
    throw new BadRequestException({ message: Object.values(errors)[0] ?? 'Validation failed', errors });
  }
  return r.data;
}
