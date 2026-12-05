import { Tag, Tooltip } from 'antd';
import { daysUntil, expiryState, formatDate, formatDateTime, formatINR, formatIndianNumber, formatVehicleNo, RESOURCES, type FieldDef } from '@tharai/shared';
import type { ReactNode } from 'react';

export const DATE_FMT = 'DD-MM-YYYY';

export function ExpiryTag({ value }: { value: string | null | undefined }) {
  if (!value) return <span style={{ color: '#bfbfbf' }}>—</span>;
  const st = expiryState(value);
  const d = daysUntil(value) ?? 0;
  const color = st === 'expired' ? 'error' : st === 'soon' ? 'warning' : 'success';
  const tip = st === 'expired' ? `Expired ${-d} day(s) ago` : st === 'soon' ? `Expires in ${d} day(s)` : `Valid · ${d} days left`;
  return (
    <Tooltip title={tip}>
      <Tag color={color} style={{ marginInlineEnd: 0 }}>
        {formatDate(value)}
      </Tag>
    </Tooltip>
  );
}

export function StatusTag({ active }: { active: boolean }) {
  return <Tag color={active ? 'success' : 'default'}>{active ? 'Active' : 'Inactive'}</Tag>;
}

export function VehicleNo({ value }: { value?: string | null }) {
  if (!value) return null;
  return (
    <span style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontWeight: 600, background: '#fffbe6', border: '1px solid #ffe58f', borderRadius: 4, padding: '0 6px', whiteSpace: 'nowrap' }}>
      {formatVehicleNo(value)}
    </span>
  );
}

/** Render a resource field value for tables / detail views */
export function renderValue(f: FieldDef, row: any): ReactNode {
  const v = row?.[f.name];
  if (f.type === 'ref' && f.ref) {
    const rel = f.ref.relation ?? f.name.replace(/Id$/, '');
    const target = RESOURCES[f.ref.resource];
    const disp = f.ref.display ?? target?.titleField ?? 'name';
    const val = row?.[rel]?.[disp];
    if (!val) return <span style={{ color: '#bfbfbf' }}>—</span>;
    return disp === 'regNo' ? <VehicleNo value={val} /> : val;
  }
  if (v === null || v === undefined || v === '') return <span style={{ color: '#bfbfbf' }}>—</span>;
  switch (f.type) {
    case 'date':
      return f.expiry ? <ExpiryTag value={v} /> : formatDate(v);
    case 'datetime':
      return formatDateTime(v);
    case 'money':
      return <span style={{ whiteSpace: 'nowrap' }}>{formatINR(v, 2)}</span>;
    case 'number':
      return formatIndianNumber(v, Number.isInteger(Number(v)) ? 0 : 2);
    case 'bool':
      return f.name === 'isActive' ? <StatusTag active={!!v} /> : v ? 'Yes' : 'No';
    case 'vehicleNo':
      return <VehicleNo value={v} />;
    case 'select':
      return f.options?.find((o) => o.value === v)?.label ?? v;
    case 'children':
      return Array.isArray(v) ? `${v.length} item(s)` : '';
    default:
      return Array.isArray(v) ? v.join(', ') : String(v);
  }
}
