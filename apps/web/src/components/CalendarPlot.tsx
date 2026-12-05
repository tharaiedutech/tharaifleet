import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Button, Segmented, Space, Spin, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMemo } from 'react';
import { NO_ENTRY, type StatusCode } from '@tharai/shared';

export type PlotView = 'month' | 'week' | 'day';

export interface CalendarPlotProps {
  view: PlotView;
  anchor: string; // YYYY-MM-DD
  onChange: (view: PlotView, anchor: string) => void;
  /** per-day counts by status code */
  days: Record<string, Record<string, number>>;
  codes: StatusCode[];
  /** subjects in scope — used to show No Entry = total − entered */
  total?: number;
  loading?: boolean;
  onDayClick?: (date: string) => void;
  extra?: React.ReactNode;
}

/** Range the plot needs for a view/anchor (Mon-start weeks) */
export function plotRange(view: PlotView, anchor: string) {
  const a = dayjs(anchor);
  if (view === 'day') return { from: a.format('YYYY-MM-DD'), to: a.format('YYYY-MM-DD') };
  if (view === 'week') {
    const mon = a.subtract((a.day() + 6) % 7, 'day');
    return { from: mon.format('YYYY-MM-DD'), to: mon.add(6, 'day').format('YYYY-MM-DD') };
  }
  const first = a.startOf('month');
  const gridStart = first.subtract((first.day() + 6) % 7, 'day');
  return { from: gridStart.format('YYYY-MM-DD'), to: gridStart.add(41, 'day').format('YYYY-MM-DD') };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Full calendar (Month / Week / Day, Today button) with per-day counts by status */
export function CalendarPlot(p: CalendarPlotProps) {
  const a = dayjs(p.anchor);
  const range = plotRange(p.view, p.anchor);
  const dates = useMemo(() => {
    const out: Dayjs[] = [];
    for (let d = dayjs(range.from); !d.isAfter(dayjs(range.to)); d = d.add(1, 'day')) out.push(d);
    return out;
  }, [range.from, range.to]);
  const today = dayjs().format('YYYY-MM-DD');

  const shift = (dir: number) => {
    const unit = p.view === 'month' ? 'month' : p.view === 'week' ? 'week' : 'day';
    p.onChange(p.view, a.add(dir, unit).format('YYYY-MM-DD'));
  };
  const title = p.view === 'month' ? a.format('MMMM YYYY') : p.view === 'week' ? `${dayjs(range.from).format('DD MMM')} – ${dayjs(range.to).format('DD MMM YYYY')}` : a.format('dddd, DD-MM-YYYY');

  const counts = (iso: string) => {
    const c = p.days[iso] ?? {};
    const entered = Object.values(c).reduce((x, y) => x + y, 0);
    const list = p.codes.filter((s) => c[s.code]).map((s) => ({ s, n: c[s.code] }));
    if (p.total !== undefined && iso <= today && p.total - entered > 0) list.push({ s: NO_ENTRY, n: p.total - entered });
    return list;
  };

  const dayCell = (d: Dayjs, big = false) => {
    const iso = d.format('YYYY-MM-DD');
    const muted = p.view === 'month' && d.month() !== a.month();
    return (
      <div
        key={iso}
        onClick={() => p.onDayClick?.(iso)}
        style={{
          border: '1px solid #f0f0f0',
          borderTop: iso === today ? '3px solid #1677ff' : '1px solid #f0f0f0',
          background: muted ? '#fafafa' : '#fff',
          minHeight: big ? 220 : 92,
          padding: 6,
          cursor: p.onDayClick ? 'pointer' : 'default',
          opacity: muted ? 0.55 : 1,
        }}
      >
        <div style={{ fontWeight: 600, color: d.day() === 0 ? '#cf1322' : '#262626', marginBottom: 4 }}>{p.view === 'month' ? d.date() : d.format('ddd DD')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {counts(iso).map(({ s, n }) => (
            <div key={s.code || 'none'} style={{ background: s.color, color: s.text ?? '#262626', borderRadius: 4, padding: '0 6px', fontSize: big ? 13 : 11, display: 'flex', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{big ? s.label : s.short || s.label}</span>
              <b>{n}</b>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <Space.Compact>
          <Button icon={<LeftOutlined />} onClick={() => shift(-1)} />
          <Button onClick={() => p.onChange(p.view, today)}>Today</Button>
          <Button icon={<RightOutlined />} onClick={() => shift(1)} />
        </Space.Compact>
        <Typography.Title level={5} style={{ margin: 0, minWidth: 180 }}>
          {title}
        </Typography.Title>
        <div style={{ flex: 1 }} />
        {p.extra}
        <Segmented value={p.view} onChange={(v) => p.onChange(v as PlotView, p.anchor)} options={[{ label: 'Month', value: 'month' }, { label: 'Week', value: 'week' }, { label: 'Day', value: 'day' }]} />
      </div>
      <Spin spinning={!!p.loading}>
        <div style={{ overflowX: 'auto' }}>
          {p.view !== 'day' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(96px, 1fr))', minWidth: 680 }}>
              {WEEKDAYS.map((w) => (
                <div key={w} style={{ textAlign: 'center', fontWeight: 600, padding: 4, background: '#f0f5ff', color: w === 'Sun' ? '#cf1322' : undefined }}>
                  {w}
                </div>
              ))}
              {dates.map((d) => dayCell(d, p.view === 'week'))}
            </div>
          )}
          {p.view === 'day' && dayCell(a, true)}
        </div>
      </Spin>
    </div>
  );
}
