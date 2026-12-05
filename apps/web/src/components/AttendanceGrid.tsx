import { CalendarOutlined, TableOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, DatePicker, Segmented } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { StatusCode } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CalendarPlot, plotRange, type PlotView } from './CalendarPlot';
import { RefSelect } from './FieldInput';
import { MonthlyGrid, type GridDay, type GridRow, type SummaryCol } from './MonthlyGrid';

export type AttendanceKind = 'VEHICLE' | 'DRIVER' | 'EMPLOYEE' | 'SUPERVISOR';
const MODULE: Record<AttendanceKind, string> = {
  VEHICLE: 'vehicles.attendance',
  DRIVER: 'drivers.attendance',
  EMPLOYEE: 'employees.attendance',
  SUPERVISOR: 'supervisors.attendance',
};

interface GridResp {
  days: GridDay[];
  codes: StatusCode[];
  rows: (GridRow & { counts: Record<string, number>; noEntry: number })[];
}

/** Monthly attendance grid (List View) + calendar plot (Calendar View) for one subject kind */
export function AttendanceGrid({
  kind,
  rowHeader,
  summary,
  scope = 'site',
  showViewToggle = true,
  defaultView = 'list',
}: {
  kind: AttendanceKind;
  rowHeader: string;
  summary: SummaryCol[];
  scope?: 'site' | 'branch' | 'none';
  showViewToggle?: boolean;
  defaultView?: 'list' | 'calendar';
}) {
  const { message } = App.useApp();
  const { can } = useAuth();
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [siteId, setSiteId] = useState<string>();
  const [view, setView] = useState<'list' | 'calendar'>(defaultView);
  const [plot, setPlot] = useState<{ view: PlotView; anchor: string }>({ view: 'month', anchor: dayjs().format('YYYY-MM-DD') });
  const scopeParam = scope === 'branch' ? { branchId: siteId } : scope === 'site' ? { siteId } : {};

  const grid = useQuery({
    queryKey: ['attendance', kind, month, siteId],
    queryFn: async () => (await api.get<GridResp>('/attendance/grid', { params: { kind, month, ...scopeParam } })).data,
    enabled: view === 'list',
  });
  const range = plotRange(plot.view, plot.anchor);
  const plotQ = useQuery({
    queryKey: ['attendance-plot', kind, range.from, range.to, siteId],
    queryFn: async () => (await api.get('/attendance/plot', { params: { kind, ...range, ...scopeParam } })).data,
    enabled: view === 'calendar',
  });

  const editable = can(MODULE[kind], 'edit');
  const setCell = async (row: GridRow, date: string, code: string | null) => {
    try {
      await api.put('/attendance/cell', { kind, subjectId: row.id, date, code });
      await grid.refetch();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const markDay = async (date: string, code: string) => {
    try {
      const { data } = await api.put('/attendance/bulk', { kind, date, code, subjectIds: (grid.data?.rows ?? []).map((r) => r.id) });
      message.success(`${data.updated} marked`);
      await grid.refetch();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const scopeFilter =
    scope === 'site' ? (
      <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 200 }} />
    ) : scope === 'branch' ? (
      <RefSelect resource="branches" value={siteId} onChange={setSiteId} placeholder="All branches" style={{ width: 200 }} />
    ) : null;

  const toggle = showViewToggle && (
    <Segmented
      value={view}
      onChange={(v) => setView(v as 'list' | 'calendar')}
      options={[
        { label: 'List View', value: 'list', icon: <TableOutlined /> },
        { label: 'Calendar View', value: 'calendar', icon: <CalendarOutlined /> },
      ]}
    />
  );

  if (view === 'calendar') {
    return (
      <div style={{ background: '#fff', padding: 12, borderRadius: 8 }}>
        <CalendarPlot
          view={plot.view}
          anchor={plot.anchor}
          onChange={(v, a) => setPlot({ view: v, anchor: a })}
          days={plotQ.data?.days ?? {}}
          codes={plotQ.data?.codes ?? []}
          total={plotQ.data?.total}
          loading={plotQ.isFetching}
          onDayClick={(d) => {
            setMonth(d.slice(0, 7));
            setView('list');
          }}
          extra={
            <>
              {scopeFilter}
              {toggle}
            </>
          }
        />
      </div>
    );
  }

  return (
    <MonthlyGrid
      days={grid.data?.days ?? []}
      rows={grid.data?.rows ?? []}
      codes={grid.data?.codes ?? []}
      loading={grid.isFetching}
      rowHeader={rowHeader}
      summary={summary}
      onSet={editable ? setCell : undefined}
      onMarkDay={editable ? markDay : undefined}
      exportName={`${kind.toLowerCase()}-attendance-${month}`}
      cellTip={(r, d) => {
        const c = r.cells[d];
        if (!c?.checkInAt) return undefined;
        const t = (x: string) => dayjs(x).format('HH:mm');
        return `In ${t(c.checkInAt)}${c.checkInAddress ? ' @ ' + c.checkInAddress : ''}${c.checkOutAt ? ` · Out ${t(c.checkOutAt)}` : ''}`;
      }}
      toolbar={
        <>
          <DatePicker picker="month" value={dayjs(month + '-01')} onChange={(d) => d && setMonth(d.format('YYYY-MM'))} format="MMM YYYY" allowClear={false} />
          {scopeFilter}
          {toggle}
        </>
      }
    />
  );
}
