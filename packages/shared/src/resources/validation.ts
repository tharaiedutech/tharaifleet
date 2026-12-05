import { z, ZodTypeAny } from 'zod';
import { isValidVehicleNo, normalizeVehicleNo, parseDateInput } from '../format';
import type { FieldDef, ResourceDef } from './types';

const blankToNull = (v: unknown) => (v === '' || v === undefined ? null : v);

function fieldSchema(f: FieldDef): ZodTypeAny {
  let s: ZodTypeAny;
  switch (f.type) {
    case 'number':
    case 'money': {
      let n = z.coerce.number({ invalid_type_error: `${f.label} must be a number` });
      if (f.min !== undefined) n = n.min(f.min, `${f.label} must be ≥ ${f.min}`);
      if (f.max !== undefined) n = n.max(f.max, `${f.label} must be ≤ ${f.max}`);
      s = n;
      break;
    }
    case 'date':
      s = z.any().transform((v, ctx) => {
        const d = parseDateInput(v);
        if (!d) {
          ctx.addIssue({ code: 'custom', message: `${f.label}: use DD-MM-YYYY` });
          return z.NEVER;
        }
        return d;
      });
      break;
    case 'datetime':
      s = z.coerce.date({ invalid_type_error: `${f.label}: invalid date-time` }).transform((d) => d.toISOString());
      break;
    case 'bool':
      s = z.preprocess((v) => {
        if (typeof v === 'string') return ['y', 'yes', 'true', '1'].includes(v.trim().toLowerCase());
        return Boolean(v);
      }, z.boolean());
      break;
    case 'email':
      s = z.string().trim().email(`${f.label}: invalid email`);
      break;
    case 'phone':
      s = z
        .string()
        .trim()
        .transform((v) => v.replace(/[\s-]/g, '').replace(/^\+91/, ''))
        .refine((v) => /^[6-9]\d{9}$/.test(v), `${f.label}: enter a 10-digit mobile number`);
      break;
    case 'vehicleNo':
      s = z
        .string()
        .trim()
        .refine(isValidVehicleNo, `${f.label}: use Indian format e.g. TN 87 J 4497`)
        .transform(normalizeVehicleNo);
      break;
    case 'select':
      s = f.options?.length
        ? z.preprocess((v) => {
            // accept label as well as value (Excel imports)
            const o = f.options!.find((o) => o.value === v || o.label === v);
            return o ? o.value : v;
          }, z.enum(f.options.map((o) => o.value) as [string, ...string[]], { errorMap: () => ({ message: `${f.label}: choose a valid option` }) }))
        : z.string().trim();
      break;
    case 'multiref':
      s = z.array(z.string());
      break;
    case 'children':
      s = z.array(z.object(buildShape(f.fields ?? [], false)).passthrough());
      break;
    case 'password':
      s = z.string().min(8, `${f.label} must be at least 8 characters`);
      break;
    default:
      s = z.string().trim().max(2000);
  }

  if (f.type === 'bool') return f.required ? s : s.optional();
  if (f.type === 'multiref' || f.type === 'children') return s.optional().default([]);
  if (f.required) {
    if (f.type === 'text' || f.type === 'textarea' || f.type === 'ref' || f.type === 'select')
      return z.preprocess(blankToNull, z.any().refine((v) => v !== null && v !== '', `${f.label} is required`).pipe(s));
    return z.preprocess(blankToNull, z.any().refine((v) => v !== null, `${f.label} is required`).pipe(s));
  }
  return z.preprocess(blankToNull, s.nullable().optional());
}

function buildShape(fields: FieldDef[], partial: boolean): Record<string, ZodTypeAny> {
  const shape: Record<string, ZodTypeAny> = {};
  for (const f of fields) {
    if (f.readOnly || f.virtual) continue;
    const fs = fieldSchema(f);
    shape[f.name] = partial ? fs.optional() : fs;
  }
  return shape;
}

/** Schema for create (partial=false) or update (partial=true). Unknown keys are stripped. */
export function buildResourceSchema(def: ResourceDef, partial = false) {
  return z.object(buildShape(def.fields, partial)).strip();
}

/** Fields that appear in the Excel import template */
export function importableFields(def: ResourceDef): FieldDef[] {
  return def.fields.filter(
    (f) => f.importable !== false && !f.readOnly && !f.virtual && f.type !== 'children' && f.type !== 'password' && f.type !== 'multiref',
  );
}
