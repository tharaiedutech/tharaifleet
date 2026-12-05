/**
 * Payroll formula language — a tiny, safe arithmetic evaluator (no eval / Function).
 *   numbers, variables (A-Z, 0-9, _), + - * / %, parentheses, comparisons (< <= > >= == !=),
 *   condition ? a : b, and functions min(), max(), round(), floor(), ceil(), abs()
 * Example:  min(BASIC + DA, 15000) * 0.12
 *           GROSS <= 21000 ? GROSS * 0.0075 : 0
 */

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const v = Number(src.slice(i, j));
      if (!Number.isFinite(v)) throw new Error(`Bad number "${src.slice(i, j)}"`);
      out.push({ t: 'num', v });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!='].includes(two)) {
      out.push({ t: 'op', v: two });
      i += 2;
      continue;
    }
    if ('+-*/%()<>?:,'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${c}"`);
  }
  return out;
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor,
  ceil: Math.ceil,
  abs: Math.abs,
};

export function evalFormula(expr: string, vars: Record<string, number>): number {
  const toks = tokenize(expr);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p];
    if (!t || (v !== undefined && !(t.t === 'op' && t.v === v))) throw new Error(`Expected "${v ?? 'value'}" in formula`);
    p++;
    return t;
  };
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v;

  const ternary = (): number => {
    const c = comparison();
    if (isOp('?')) {
      eat('?');
      const a = ternary();
      eat(':');
      const b = ternary();
      return c ? a : b;
    }
    return c;
  };
  const comparison = (): number => {
    let l = additive();
    while (peek()?.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(String(peek()!.v))) {
      const op = eat().v as string;
      const r = additive();
      l = Number(op === '<' ? l < r : op === '<=' ? l <= r : op === '>' ? l > r : op === '>=' ? l >= r : op === '==' ? l === r : l !== r);
    }
    return l;
  };
  const additive = (): number => {
    let l = term();
    while (isOp('+') || isOp('-')) {
      const op = eat().v;
      const r = term();
      l = op === '+' ? l + r : l - r;
    }
    return l;
  };
  const term = (): number => {
    let l = unary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = eat().v;
      const r = unary();
      l = op === '*' ? l * r : op === '/' ? (r === 0 ? 0 : l / r) : l % r;
    }
    return l;
  };
  const unary = (): number => {
    if (isOp('-')) {
      eat('-');
      return -unary();
    }
    if (isOp('+')) {
      eat('+');
      return unary();
    }
    return primary();
  };
  const primary = (): number => {
    const t = peek();
    if (!t) throw new Error('Formula ended unexpectedly');
    if (t.t === 'num') {
      p++;
      return t.v;
    }
    if (t.t === 'id') {
      p++;
      if (isOp('(')) {
        const fn = FUNCS[t.v.toLowerCase()];
        if (!fn) throw new Error(`Unknown function ${t.v}()`);
        eat('(');
        const args: number[] = [];
        if (!isOp(')')) {
          args.push(ternary());
          while (isOp(',')) {
            eat(',');
            args.push(ternary());
          }
        }
        eat(')');
        return fn(...args);
      }
      const key = t.v.toUpperCase();
      if (!(key in vars)) throw new Error(`Unknown variable ${t.v}`);
      return vars[key];
    }
    if (isOp('(')) {
      eat('(');
      const v = ternary();
      eat(')');
      return v;
    }
    throw new Error(`Unexpected "${t.v}" in formula`);
  };

  const v = ternary();
  if (p < toks.length) throw new Error(`Unexpected "${(toks[p] as any).v}" in formula`);
  return Number.isFinite(v) ? v : 0;
}

/** Variables available to every formula (component codes computed earlier are added too) */
export const PAYROLL_VARIABLES: { name: string; help: string }[] = [
  { name: 'MONTHLY_BASIC', help: 'Monthly basic from the salary assignment' },
  { name: 'WORKING_DAYS', help: 'Divisor from the template (22 / 26 / actual working days) or override' },
  { name: 'PAID_DAYS', help: 'Present + ½·Half days + Paid leave (+ Holidays when paid)' },
  { name: 'PRESENT', help: 'Days marked P' },
  { name: 'HALF_DAYS', help: 'Days marked HD' },
  { name: 'PAID_LEAVE', help: 'Days marked PL' },
  { name: 'HOLIDAYS', help: 'Days marked H' },
  { name: 'ABSENT', help: 'Days marked A' },
  { name: 'TRIPS', help: 'Completed trips (drivers)' },
  { name: 'KM', help: 'Kilometres on completed trips (drivers)' },
  { name: 'DAILY_RATE', help: 'MONTHLY_BASIC ÷ WORKING_DAYS' },
  { name: 'GROSS', help: 'Sum of earnings computed so far' },
];

export interface DefaultComponent {
  code: string;
  name: string;
  category: 'EARNING' | 'DEDUCTION' | 'EMPLOYER_CONTRIBUTION';
  method: 'FIXED' | 'FORMULA' | 'ATTENDANCE_BASED' | 'TRIP_KM_BASED' | 'SLAB';
  amount?: number;
  formula?: string;
  slabs?: { from: number; to: number | null; amount?: number; pct?: number }[];
  sortOrder: number;
}

/** "Seed Defaults" — Tamil Nadu bus-operator salary structure (edit freely after seeding) */
export const DEFAULT_COMPONENTS: DefaultComponent[] = [
  { code: 'BASIC', name: 'Basic (attendance based)', category: 'EARNING', method: 'ATTENDANCE_BASED', sortOrder: 10 },
  { code: 'DA', name: 'Dearness Allowance', category: 'EARNING', method: 'FORMULA', formula: 'BASIC * 0.10', sortOrder: 20 },
  { code: 'HRA', name: 'House Rent Allowance', category: 'EARNING', method: 'FORMULA', formula: 'BASIC * 0.15', sortOrder: 30 },
  { code: 'BATA', name: 'Bata (per day present)', category: 'EARNING', method: 'FORMULA', formula: 'PRESENT * 100', sortOrder: 40 },
  { code: 'TRIP_ALW', name: 'Trip Allowance (per trip)', category: 'EARNING', method: 'TRIP_KM_BASED', amount: 40, formula: 'TRIPS', sortOrder: 50 },
  { code: 'KM_ALW', name: 'KM Allowance (per km)', category: 'EARNING', method: 'TRIP_KM_BASED', amount: 0.5, formula: 'KM', sortOrder: 55 },
  { code: 'PF', name: 'Provident Fund (12%)', category: 'DEDUCTION', method: 'FORMULA', formula: 'round(min(BASIC + DA, 15000) * 0.12)', sortOrder: 100 },
  { code: 'ESI', name: 'ESI (0.75%)', category: 'DEDUCTION', method: 'FORMULA', formula: 'GROSS <= 21000 ? ceil(GROSS * 0.0075) : 0', sortOrder: 110 },
  {
    code: 'PT', name: 'Professional Tax', category: 'DEDUCTION', method: 'SLAB', formula: 'GROSS', sortOrder: 120,
    slabs: [{ from: 0, to: 21000, amount: 0 }, { from: 21000.01, to: 30000, amount: 135 }, { from: 30000.01, to: null, amount: 208 }],
  },
  { code: 'ADV_REC', name: 'Advance Recovery', category: 'DEDUCTION', method: 'FIXED', amount: 0, sortOrder: 130 },
  { code: 'PF_ER', name: 'PF – Employer (12%)', category: 'EMPLOYER_CONTRIBUTION', method: 'FORMULA', formula: 'round(min(BASIC + DA, 15000) * 0.12)', sortOrder: 200 },
  { code: 'ESI_ER', name: 'ESI – Employer (3.25%)', category: 'EMPLOYER_CONTRIBUTION', method: 'FORMULA', formula: 'GROSS <= 21000 ? ceil(GROSS * 0.0325) : 0', sortOrder: 210 },
];

export const DEFAULT_TEMPLATES: { name: string; forCategory: 'DRIVER' | 'EMPLOYEE' | 'SUPERVISOR'; dailyRateBasis: 'DAYS_22' | 'DAYS_26' | 'ACTUAL_WORKING_DAYS'; codes: string[] }[] = [
  { name: 'Driver – Monthly', forCategory: 'DRIVER', dailyRateBasis: 'DAYS_26', codes: ['BASIC', 'DA', 'HRA', 'BATA', 'TRIP_ALW', 'PF', 'ESI', 'PT', 'ADV_REC', 'PF_ER', 'ESI_ER'] },
  { name: 'Office Staff – Monthly', forCategory: 'EMPLOYEE', dailyRateBasis: 'DAYS_26', codes: ['BASIC', 'DA', 'HRA', 'PF', 'ESI', 'PT', 'ADV_REC', 'PF_ER', 'ESI_ER'] },
  { name: 'Supervisor – Monthly', forCategory: 'SUPERVISOR', dailyRateBasis: 'DAYS_26', codes: ['BASIC', 'DA', 'HRA', 'PF', 'ESI', 'PT', 'ADV_REC', 'PF_ER', 'ESI_ER'] },
];

/** EMI for a reducing-balance loan (rounded to rupee) */
export function emiAmount(principal: number, annualPct: number, months: number): number {
  if (months <= 0) return 0;
  const r = annualPct / 12 / 100;
  if (r === 0) return Math.round(principal / months);
  const f = Math.pow(1 + r, months);
  return Math.round((principal * r * f) / (f - 1));
}
