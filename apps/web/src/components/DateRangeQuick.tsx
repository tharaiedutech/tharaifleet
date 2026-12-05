import { DatePicker, Segmented, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { DATE_FMT } from './display';

export type QuickKey = 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';
export interface DateRange {
  from: string;
  to: string;
  key: QuickKey;
}

const iso = (d: Dayjs) => d.format('YYYY-MM-DD');

export function quickRange(key: QuickKey, now = dayjs()): DateRange {
  switch (key) {
    case 'yesterday':
      return { key, from: iso(now.subtract(1, 'day')), to: iso(now.subtract(1, 'day')) };
    case 'week': {
      const mon = now.subtract((now.day() + 6) % 7, 'day'); // ISO week (Mon start)
      return { key, from: iso(mon), to: iso(now) };
    }
    case 'month':
      return { key, from: iso(now.startOf('month')), to: iso(now) };
    case 'year':
      return { key, from: iso(now.startOf('year')), to: iso(now) };
    default:
      return { key: 'today', from: iso(now), to: iso(now) };
  }
}

/** Today · Yesterday · This Week · This Month · This Year · Custom Date */
export function DateRangeQuick({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  const [custom, setCustom] = useState(value.key === 'custom');
  return (
    <Space wrap>
      <Segmented
        value={custom ? 'custom' : value.key}
        onChange={(k) => {
          const key = k as QuickKey;
          setCustom(key === 'custom');
          if (key !== 'custom') onChange(quickRange(key));
        }}
        options={[
          { label: 'Today', value: 'today' },
          { label: 'Yesterday', value: 'yesterday' },
          { label: 'This Week', value: 'week' },
          { label: 'This Month', value: 'month' },
          { label: 'This Year', value: 'year' },
          { label: 'Custom Date', value: 'custom' },
        ]}
      />
      {custom && (
        <DatePicker.RangePicker
          format={DATE_FMT}
          value={[dayjs(value.from), dayjs(value.to)]}
          disabledDate={(d) => d.isAfter(dayjs(), 'day')}
          onChange={(r) => r?.[0] && r[1] && onChange({ key: 'custom', from: iso(r[0]), to: iso(r[1]) })}
        />
      )}
    </Space>
  );
}
