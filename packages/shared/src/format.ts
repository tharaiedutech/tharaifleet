/** Formatting helpers shared by API (exports/PDF) and web. India conventions. */

export const TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MIN = 330;

/** 3040000 -> "30,40,000" (Indian digit grouping) */
export function formatIndianNumber(value: number | string | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** 3040000 -> "₹30,40,000" ; decimals default 0 for tiles, pass 2 for ledgers */
export function formatINR(value: number | string | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  const s = formatIndianNumber(Math.abs(n), decimals);
  return (n < 0 ? '-₹' : '₹') + s;
}

/** Compact INR for KPI tiles: 1.2 Cr, 34.5 L, 12.3 K */
export function formatINRCompact(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return formatINR(n);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Shift a Date to IST wall-clock components */
function istParts(d: Date) {
  const t = new Date(d.getTime() + IST_OFFSET_MIN * 60000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mi: t.getUTCMinutes() };
}

/**
 * Date-only values (Postgres DATE) arrive as "YYYY-MM-DD" or midnight-UTC ISO strings.
 * They must NOT be shifted by timezone. Timestamps are shown in IST.
 */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && (value.length === 10 || value.includes('T00:00:00'))) {
    const [y, m, d] = value.slice(0, 10).split('-');
    return `${d}-${m}-${y}`;
  }
  const dt = value instanceof Date ? value : new Date(value);
  if (isNaN(dt.getTime())) return '';
  const p = istParts(dt);
  return `${pad(p.d)}-${pad(p.m)}-${p.y}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '';
  const dt = value instanceof Date ? value : new Date(value);
  if (isNaN(dt.getTime())) return '';
  const p = istParts(dt);
  return `${pad(p.d)}-${pad(p.m)}-${p.y} ${pad(p.hh)}:${pad(p.mi)}`;
}

/** Today's date in IST as YYYY-MM-DD */
export function todayIST(): string {
  const p = istParts(new Date());
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** Parse DD-MM-YYYY / DD/MM/YYYY / YYYY-MM-DD / Excel serial into YYYY-MM-DD (or null) */
export function parseDateInput(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === 'number') {
    // Excel serial date (days since 1899-12-30)
    const ms = Math.round((v - 25569) * 86400000);
    return parseDateInput(new Date(ms));
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

/** Whole days from today (IST) until a date-only value. Negative = past. */
export function daysUntil(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const iso = typeof value === 'string' ? value.slice(0, 10) : parseDateInput(value);
  if (!iso) return null;
  const a = Date.parse(todayIST() + 'T00:00:00Z');
  const b = Date.parse(iso + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

export type ExpiryState = 'expired' | 'soon' | 'ok' | 'none';
export function expiryState(value: string | Date | null | undefined, soonDays = 30): ExpiryState {
  const d = daysUntil(value);
  if (d === null) return 'none';
  if (d < 0) return 'expired';
  if (d <= soonDays) return 'soon';
  return 'ok';
}

/** "tn87j4497" / "TN-87-J-4497" -> "TN87J4497" */
export function normalizeVehicleNo(v: string): string {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** "TN87J4497" -> "TN 87 J 4497"; "TN87AB1234" -> "TN 87 AB 1234"; BH series "22BH1234AA" kept grouped */
export function formatVehicleNo(v: string | null | undefined): string {
  const s = normalizeVehicleNo(v || '');
  let m = s.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  if (m) return [m[1], m[2], m[3], m[4]].filter(Boolean).join(' ');
  m = s.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
  return s;
}

export function isValidVehicleNo(v: string): boolean {
  const s = normalizeVehicleNo(v);
  return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(s) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s);
}

/** Age in years (1 decimal) from a date-only value */
export function ageYears(from: string | Date | null | undefined): number | null {
  const d = daysUntil(from);
  if (d === null) return null;
  return Math.round((-d / 365.25) * 10) / 10;
}
