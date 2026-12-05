import { Checkbox, DatePicker, Input, InputNumber, Select, Switch } from 'antd';
import dayjs from 'dayjs';
import { formatIndianNumber, formatVehicleNo, isValidVehicleNo, type FieldDef } from '@tharai/shared';
import { useLookup, useMasterOptions } from '../api/hooks';
import { DATE_FMT } from './display';

interface Ctl<T = any> {
  value?: T;
  onChange?: (v: T) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function RefSelect({ resource, value, onChange, multiple, params, disabled, placeholder, allowClear = true, style }: Ctl & { resource: string; multiple?: boolean; params?: Record<string, unknown>; allowClear?: boolean; style?: React.CSSProperties }) {
  const { data, isLoading } = useLookup(resource, params);
  return (
    <Select
      showSearch
      allowClear={allowClear}
      mode={multiple ? 'multiple' : undefined}
      loading={isLoading}
      disabled={disabled}
      value={value ?? (multiple ? [] : undefined)}
      onChange={(v) => onChange?.(v ?? (multiple ? [] : null))}
      placeholder={placeholder ?? 'Select'}
      optionFilterProp="search"
      style={style ?? { width: '100%' }}
      options={(data ?? []).map((o) => ({ value: o.value, label: o.extra ? `${o.label} (${o.extra})` : o.label, search: `${o.label} ${o.extra ?? ''}`.toLowerCase() }))}
      filterOption={(input, opt) => String(opt?.search ?? '').includes(input.toLowerCase().replace(/\s+/g, ' '))}
    />
  );
}

export function MasterSelect({ group, value, onChange, disabled, placeholder, allowClear = true, style }: Ctl & { group: string; allowClear?: boolean; style?: React.CSSProperties }) {
  const { data, isLoading } = useMasterOptions([group]);
  const opts = data?.[group] ?? [];
  // keep a stored value visible even if it was removed from the master list
  const options = value && !opts.some((o) => o.value === value) ? [...opts, { value, label: value }] : opts;
  return (
    <Select showSearch allowClear={allowClear} loading={isLoading} disabled={disabled} value={value ?? undefined} onChange={(v) => onChange?.(v ?? null)} placeholder={placeholder ?? 'Select'} options={options} style={style ?? { width: '100%' }} />
  );
}

export function DateInput({ value, onChange, disabled, placeholder }: Ctl<string | null>) {
  return (
    <DatePicker
      style={{ width: '100%' }}
      format={DATE_FMT}
      disabled={disabled}
      placeholder={placeholder ?? 'DD-MM-YYYY'}
      value={value ? dayjs(String(value).slice(0, 10)) : null}
      onChange={(d) => onChange?.(d ? d.format('YYYY-MM-DD') : null)}
    />
  );
}

export function DateTimeInput({ value, onChange, disabled }: Ctl<string | null>) {
  return (
    <DatePicker
      showTime={{ format: 'HH:mm' }}
      style={{ width: '100%' }}
      format={`${DATE_FMT} HH:mm`}
      disabled={disabled}
      value={value ? dayjs(value) : null}
      onChange={(d) => onChange?.(d ? d.toISOString() : null)}
    />
  );
}

export function MoneyInput({ value, onChange, disabled, min }: Ctl<number | null> & { min?: number }) {
  return (
    <InputNumber
      style={{ width: '100%' }}
      prefix="₹"
      min={min}
      disabled={disabled}
      value={value as any}
      onChange={(v) => onChange?.(v as number | null)}
      formatter={(v) => (v === undefined || v === null || v === '' ? '' : formatIndianNumber(String(v).split('.')[0]) + (String(v).includes('.') ? '.' + String(v).split('.')[1] : ''))}
      parser={(v) => (v ?? '').replace(/[₹,\s]/g, '') as any}
    />
  );
}

/** One control for any resource field (used by FormWizard + filters) */
export function FieldInput({ field: f, params, ...ctl }: Ctl & { field: FieldDef; params?: Record<string, unknown> }) {
  switch (f.type) {
    case 'textarea':
      return <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} value={ctl.value ?? ''} onChange={(e) => ctl.onChange?.(e.target.value)} disabled={ctl.disabled} placeholder={f.placeholder} />;
    case 'number':
      return <InputNumber style={{ width: '100%' }} min={f.min} max={f.max} value={ctl.value} onChange={(v) => ctl.onChange?.(v)} disabled={ctl.disabled} placeholder={f.placeholder} />;
    case 'money':
      return <MoneyInput {...ctl} min={f.min} />;
    case 'date':
      return <DateInput {...ctl} />;
    case 'datetime':
      return <DateTimeInput {...ctl} />;
    case 'bool':
      return <Switch checked={!!ctl.value} onChange={(v) => ctl.onChange?.(v)} disabled={ctl.disabled} checkedChildren="Yes" unCheckedChildren="No" />;
    case 'select':
      if (f.master) return <MasterSelect group={f.master} {...ctl} />;
      return <Select allowClear showSearch optionFilterProp="label" style={{ width: '100%' }} options={f.options} value={ctl.value ?? undefined} onChange={(v) => ctl.onChange?.(v ?? null)} disabled={ctl.disabled} placeholder="Select" />;
    case 'ref':
      return <RefSelect resource={f.ref!.resource} params={params} {...ctl} />;
    case 'multiref':
      return <RefSelect resource={f.ref!.resource} multiple params={params} {...ctl} />;
    case 'phone':
      return <Input addonBefore="+91" maxLength={10} inputMode="numeric" value={ctl.value ?? ''} onChange={(e) => ctl.onChange?.(e.target.value.replace(/\D/g, ''))} disabled={ctl.disabled} />;
    case 'email':
      return <Input type="email" value={ctl.value ?? ''} onChange={(e) => ctl.onChange?.(e.target.value)} disabled={ctl.disabled} />;
    case 'password':
      return <Input.Password autoComplete="new-password" value={ctl.value ?? ''} onChange={(e) => ctl.onChange?.(e.target.value)} disabled={ctl.disabled} />;
    case 'vehicleNo':
      return (
        <Input
          value={ctl.value && !String(ctl.value).includes(' ') && isValidVehicleNo(ctl.value) ? formatVehicleNo(ctl.value) : ctl.value ?? ''}
          onChange={(e) => ctl.onChange?.(e.target.value.toUpperCase())}
          onBlur={() => ctl.value && isValidVehicleNo(ctl.value) && ctl.onChange?.(formatVehicleNo(ctl.value))}
          disabled={ctl.disabled}
          placeholder={f.placeholder ?? 'TN 87 J 4497'}
          style={{ fontFamily: 'ui-monospace, Consolas, monospace', textTransform: 'uppercase' }}
        />
      );
    default:
      return <Input value={ctl.value ?? ''} onChange={(e) => ctl.onChange?.(e.target.value)} disabled={ctl.disabled} placeholder={f.placeholder} />;
  }
}

export { Checkbox };
