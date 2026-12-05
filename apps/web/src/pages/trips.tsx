import { CalendarOutlined, CaretRightOutlined, CheckCircleOutlined, PlayCircleOutlined, StopOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, App, Button, Card, Checkbox, Col, Collapse, DatePicker, Empty, Form, InputNumber, Modal, Row, Segmented, Select, Space, Statistic, Switch, Table, Tag, Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatDateTime, formatIndianNumber, TRIP_CALENDAR } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DateRangeQuick, quickRange, type DateRange } from '../components/DateRangeQuick';
import { DATE_FMT, VehicleNo } from '../components/display';
import { ExportButtons } from '../components/ExportButtons';
import { DateTimeInput, RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { MonthlyGrid } from '../components/MonthlyGrid';
import { PageTitle } from '../layout/AppShell';
import { DynamicForm, type DynamicFormHandle } from './forms';

const COLORS = ['#1677ff', '#13c2c2', '#fa8c16', '#722ed1', '#eb2f96', '#52c41a'];
export const STATUS_COLOR: Record<string, string> = { SCHEDULED: 'default', STARTED: 'processing', ENDED: 'success', NOT_OPERATED: 'warning', CANCELLED: 'error' };
export const StatusTag = ({ s }: { s: string }) => <Tag color={STATUS_COLOR[s]}>{s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Tag>;

// ───────────── Start / End / Not operated (shared by list, planning and phone view) ─────────────

export function useTripActions(onDone?: () => void) {
  const { message } = App.useApp();
  const inv = useInvalidate();
  const [modal, setModal] = useState<{ kind: 'start' | 'end' | 'not'; trip: any } | null>(null);
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState<any[]>([]);
  const refs = useRef<Record<string, DynamicFormHandle | null>>({});

  const open = (kind: 'start' | 'end' | 'not', trip: any) => {
    form.resetFields();
    form.setFieldsValue({ at: dayjs().toISOString(), odometer: kind === 'end' ? undefined : trip.startOdometer ?? undefined });
    setCustom([]);
    refs.current = {};
    if (kind !== 'not')
      api.get('/forms/active', { params: { event: kind === 'start' ? 'TRIP_START' : 'TRIP_END', siteId: trip.siteId } }).then(({ data }) => setCustom(data)).catch(() => undefined);
    setModal({ kind, trip });
  };
  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      const path = modal!.kind === 'not' ? 'not-operated' : modal!.kind;
      const filled: { id: string; data: any }[] = [];
      for (const t of custom) {
        try {
          filled.push({ id: t.id, data: await refs.current[t.id]!.collect('Trip', modal!.trip.id) });
        } catch (e: any) {
          throw new Error(e?.errorFields ? `Fill the required fields in "${t.name}"` : e?.message ?? String(e));
        }
      }
      await api.post(`/trips/${modal!.trip.id}/${path}`, v);
      for (const f of filled) await api.post(`/forms/${f.id}/submit`, { ...f.data, entityType: 'Trip', entityId: modal!.trip.id });
      message.success(modal!.kind === 'start' ? 'Trip started' : modal!.kind === 'end' ? 'Trip ended' : 'Marked not operated');
      inv('trips');
      setModal(null);
      onDone?.();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const ui = (
    <Modal
      open={!!modal}
      onCancel={() => setModal(null)}
      onOk={submit}
      confirmLoading={busy}
      title={modal && `${modal.kind === 'start' ? 'Start' : modal.kind === 'end' ? 'End' : 'Not operated'} · ${modal.trip.tripNo}`}
      okText={modal?.kind === 'not' ? 'Mark not operated' : modal?.kind === 'start' ? 'Start trip' : 'End trip'}
    >
      <Form form={form} layout="vertical">
        {modal?.kind !== 'not' ? (
          <>
            <Form.Item name="at" label={modal?.kind === 'start' ? 'Start time' : 'End time'}>
              <DateTimeInput />
            </Form.Item>
            <Form.Item
              name="odometer"
              label={modal?.kind === 'start' ? 'Start odometer' : 'End odometer'}
              extra={modal?.kind === 'end' && modal.trip.startOdometer ? `Start odometer was ${formatIndianNumber(modal.trip.startOdometer)}` : undefined}
              rules={modal?.kind === 'end' ? [{ required: true, message: 'Enter the end odometer' }] : []}
            >
              <InputNumber min={0} style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
            {modal?.kind === 'end' && (
              <Form.Item name="tollsCrossed" label="Tolls crossed">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            )}
          </>
        ) : (
          <Form.Item name="reason" label="Reason" rules={[{ required: true, message: 'Give a reason' }]}>
            <Select options={['Vehicle breakdown', 'Driver absent', 'Client cancelled', 'Holiday', 'Other'].map((x) => ({ value: x, label: x }))} />
          </Form.Item>
        )}
      </Form>
      {modal?.kind !== 'not' && custom.map((t) => (
        <Card key={t.id} size="small" title={t.name} style={{ marginTop: 8 }}>
          <DynamicForm ref={(r) => { refs.current[t.id] = r; }} fields={t.fields} />
        </Card>
      ))}
    </Modal>
  );
  return { open, ui };
}

export function TripsList() {
  const { can } = useAuth();
  const actions = useTripActions();
  return (
    <>
      <ListPage
        resource="trips"
        basePath="/trips"
        attachmentEntity="Trip"
        render={{ status: (r) => <StatusTag s={r.status} /> }}
        rowActions={
          can('trips', 'edit')
            ? [
                { key: 'start', icon: <PlayCircleOutlined />, label: 'Start trip', onClick: (r) => actions.open('start', r), hidden: (r) => r.status !== 'SCHEDULED' },
                { key: 'end', icon: <CheckCircleOutlined />, label: 'End trip', onClick: (r) => actions.open('end', r), hidden: (r) => !['SCHEDULED', 'STARTED'].includes(r.status) },
                { key: 'not', icon: <StopOutlined />, label: 'Not operated', onClick: (r) => actions.open('not', r), hidden: (r) => !['SCHEDULED', 'STARTED'].includes(r.status) },
              ]
            : []
        }
      />
      {actions.ui}
    </>
  );
}
export const TripForm = () => <FormWizard resource="trips" basePath="/trips" />;

// ───────────── Trip dashboard ─────────────

function Kpi({ title, k, suffix }: { title: string; k: any; suffix?: string }) {
  const up = (k?.delta ?? 0) >= 0;
  return (
    <Card size="small">
      <Statistic title={title} value={k?.value ?? 0} formatter={(v) => formatIndianNumber(Number(v))} suffix={suffix} />
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        prev {formatIndianNumber(k?.prev ?? 0)}
        {k?.delta !== null && k?.delta !== undefined && (
          <span style={{ color: up ? '#389e0d' : '#cf1322', marginLeft: 6 }}>
            {up ? '▲' : '▼'} {Math.abs(k.delta)}%
          </span>
        )}
      </Typography.Text>
    </Card>
  );
}

export function TripDashboard() {
  const [range, setRange] = useState<DateRange>(quickRange('week'));
  const [siteId, setSiteId] = useState<string>();
  const [vehicleId, setVehicleId] = useState<string>();
  const [driverId, setDriverId] = useState<string>();
  const [chart, setChart] = useState<'area' | 'bar' | 'line'>('area');
  const params = { from: range.from, to: range.to, siteId, vehicleId, driverId };
  const q = useQuery({ queryKey: ['trip-dash', params], queryFn: async () => (await api.get('/trips/dashboard', { params })).data });
  const d = q.data;
  const Chart = chart === 'bar' ? BarChart : chart === 'line' ? LineChart : AreaChart;
  return (
    <div>
      <PageTitle title="Trip Dashboard" extra={<ExportButtons url="/r/trips/export" params={{ from: range.from, to: range.to, siteId }} name="trips" />} />
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <DateRangeQuick value={range} onChange={setRange} />
          <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 190 }} />
          <RefSelect resource="vehicles" value={vehicleId} onChange={setVehicleId} placeholder="All vehicles" params={{ siteId }} style={{ width: 170 }} />
          <RefSelect resource="drivers" value={driverId} onChange={setDriverId} placeholder="All operators" params={{ siteId }} style={{ width: 180 }} />
        </Space>
        {d && (
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 12 }}>
            Compared with {formatDate(d.range.prevFrom)} – {formatDate(d.range.prevTo)}
          </Typography.Text>
        )}
      </Card>
      {!d ? (
        <Card loading />
      ) : (
        <>
          <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
            {[
              ['Total Trips', d.kpis.totalTrips],
              ['Total KM', d.kpis.totalKm, 'km'],
              ['GPS KM', d.kpis.gpsKm, 'km'],
              ['Completed', d.kpis.completed],
              ['Operated Vehicles', d.kpis.operatedVehicles],
              ['Not Operated Vehicles', d.kpis.notOperatedVehicles],
              ['Operators', d.kpis.operators],
              ['Trips without Operator', d.kpis.noOperator],
            ].map(([t, k, s]) => (
              <Col xs={12} md={6} key={t as string}>
                <Kpi title={t as string} k={k} suffix={s as string} />
              </Col>
            ))}
          </Row>
          <Row gutter={[12, 12]}>
            <Col xs={24} xl={14}>
              <Card size="small" title="Site trip volume" extra={<Segmented size="small" value={chart} onChange={(v) => setChart(v as any)} options={['area', 'bar', 'line'].map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))} />}>
                <ResponsiveContainer width="100%" height={260}>
                  <Chart data={d.siteSeries.map((x: any) => ({ ...x, day: formatDate(x.date).slice(0, 5) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" />
                    <YAxis allowDecimals={false} />
                    <RTooltip />
                    <Legend />
                    {d.siteNames.map((s: string, i: number) =>
                      chart === 'bar' ? (
                        <Bar key={s} dataKey={s} stackId="a" fill={COLORS[i % COLORS.length]} />
                      ) : chart === 'line' ? (
                        <Line key={s} dataKey={s} stroke={COLORS[i % COLORS.length]} strokeWidth={2} />
                      ) : (
                        <Area key={s} dataKey={s} stackId="a" stroke={COLORS[i % COLORS.length]} fill={COLORS[i % COLORS.length]} fillOpacity={0.25} />
                      ),
                    )}
                  </Chart>
                </ResponsiveContainer>
              </Card>
            </Col>
            <Col xs={24} xl={10}>
              <Card size="small" title="GPS tracking accuracy (GPS KM ÷ odometer KM)">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={d.gpsAccuracy.map((x: any) => ({ ...x, day: formatDate(x.date).slice(0, 5) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" />
                    <YAxis domain={[80, 105]} unit="%" />
                    <RTooltip />
                    <Line dataKey="accuracy" name="Accuracy %" stroke="#52c41a" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </Card>
            </Col>
            <Col xs={24} xl={8}>
              <Card size="small" title="Department trip volume">
                <Table
                  size="small"
                  pagination={{ pageSize: 8, size: 'small' }}
                  rowKey={(r: any) => r.site + r.department}
                  dataSource={[...d.departments].sort((a: any, b: any) => b.trips - a.trips)}
                  columns={[{ title: 'Site', dataIndex: 'site' }, { title: 'Department', dataIndex: 'department' }, { title: 'Trips', dataIndex: 'trips', align: 'right' }]}
                />
              </Card>
            </Col>
            <Col xs={24} xl={16}>
              <Card size="small" title="Top vehicles by KM">
                <Table
                  size="small"
                  pagination={false}
                  rowKey="vehicle"
                  dataSource={d.topVehicles}
                  columns={[
                    { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                    { title: 'Trips', dataIndex: 'trips', align: 'right' },
                    { title: 'Total KM', dataIndex: 'km', align: 'right', render: (v: number) => formatIndianNumber(v) },
                    { title: 'GPS KM', dataIndex: 'gpsKm', align: 'right', render: (v: number) => formatIndianNumber(v) },
                  ]}
                />
              </Card>
            </Col>
            <Col span={24}>
              <Card size="small" title="Recent trips">
                <Table
                  size="small"
                  pagination={false}
                  rowKey="id"
                  scroll={{ x: 'max-content' }}
                  dataSource={d.recent}
                  columns={[
                    { title: 'Trip Id', dataIndex: 'tripNo' },
                    { title: 'Date', dataIndex: 'tripDate', render: formatDate },
                    { title: 'Site', dataIndex: 'site' },
                    { title: 'Route', dataIndex: 'route' },
                    { title: 'Type', dataIndex: 'tripType' },
                    { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                    { title: 'Driver', dataIndex: 'driver' },
                    { title: 'KM', dataIndex: 'km', align: 'right' },
                    { title: 'Status', dataIndex: 'status', render: (s: string) => <StatusTag s={s} /> },
                  ]}
                />
              </Card>
            </Col>
          </Row>
        </>
      )}
    </div>
  );
}

// ───────────── Daily planning ─────────────

export function DailyPlanning() {
  const [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [siteId, setSiteId] = useState<string>();
  const [show, setShow] = useState<'all' | 'operated' | 'not'>('all');
  const { message } = App.useApp();
  const { can } = useAuth();
  const editable = can('trips.planning', 'edit');
  const q = useQuery({ queryKey: ['planning', date, siteId], queryFn: async () => (await api.get('/trips/planning', { params: { date, siteId } })).data as any[] });
  const actions = useTripActions(() => q.refetch());

  const groups = useMemo(() => {
    const rows = (q.data ?? []).filter((t) => (show === 'all' ? true : show === 'operated' ? t.operated : !t.operated));
    const m = new Map<string, any[]>();
    for (const t of rows) {
      const k = !t.operatedVehicleId || !t.operatedDriverId ? 'Unassigned' : t.shiftCode || 'GN';
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()].sort(([a], [b]) => (a === 'Unassigned' ? -1 : b === 'Unassigned' ? 1 : a.localeCompare(b)));
  }, [q.data, show]);

  const assign = async (id: string, patch: Record<string, string | null>) => {
    try {
      await api.patch(`/trips/${id}/assign`, patch);
      q.refetch();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    { title: 'Trip Id', dataIndex: 'tripNo', width: 170 },
    { title: 'Time', dataIndex: 'scheduledStart', width: 70, render: (v: string) => dayjs(v).format('HH:mm') },
    { title: 'Site', key: 'site', render: (_: any, t: any) => t.site?.name },
    { title: 'Route', dataIndex: 'routeName' },
    { title: 'Type', dataIndex: 'tripType', width: 80 },
    {
      title: 'Vehicle',
      key: 'veh',
      width: 190,
      render: (_: any, t: any) =>
        editable && !t.operated ? (
          <RefSelect resource="vehicles" value={t.operatedVehicleId} params={{ siteId: t.siteId }} onChange={(v) => assign(t.id, { operatedVehicleId: v })} style={{ width: 180 }} />
        ) : (
          <VehicleNo value={t.vehicleNo} />
        ),
    },
    {
      title: 'Driver',
      key: 'drv',
      width: 210,
      render: (_: any, t: any) =>
        editable && !t.operated ? (
          <RefSelect resource="drivers" value={t.operatedDriverId} params={{ siteId: t.siteId }} onChange={(v) => assign(t.id, { operatedDriverId: v })} style={{ width: 200 }} />
        ) : (
          t.driverName
        ),
    },
    { title: 'Status', dataIndex: 'status', width: 110, render: (s: string) => <StatusTag s={s} /> },
    {
      title: 'Action',
      key: 'act',
      width: 150,
      render: (_: any, t: any) => (
        <Space size={4}>
          {t.status === 'SCHEDULED' && <Button size="small" icon={<PlayCircleOutlined />} onClick={() => actions.open('start', t)}>Start</Button>}
          {['SCHEDULED', 'STARTED'].includes(t.status) && <Button size="small" type="primary" ghost onClick={() => actions.open('end', t)}>End</Button>}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageTitle title="Daily Planning" extra={<ExportButtons url="/r/trips/export" params={{ from: date, to: date, siteId }} name={`planning-${date}`} />} />
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <DatePicker value={dayjs(date)} format={DATE_FMT} allowClear={false} onChange={(d) => d && setDate(d.format('YYYY-MM-DD'))} />
          <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 200 }} />
          <Segmented value={show} onChange={(v) => setShow(v as any)} options={[{ label: 'All', value: 'all' }, { label: 'Operated', value: 'operated' }, { label: 'Not Operated', value: 'not' }]} />
          <Typography.Text type="secondary">
            {q.data?.length ?? 0} trips · {q.data?.filter((t) => t.operated).length ?? 0} operated
          </Typography.Text>
        </Space>
      </Card>
      {q.isLoading ? (
        <Card loading />
      ) : groups.length === 0 ? (
        <Card>
          <Empty description="No trips planned for this date — use Schedule Trip to create them." />
        </Card>
      ) : (
        <Collapse
          defaultActiveKey={groups.map(([k]) => k)}
          expandIcon={({ isActive }) => <CaretRightOutlined rotate={isActive ? 90 : 0} />}
          items={groups.map(([k, rows]) => ({
            key: k,
            label: (
              <Space>
                <b>{k === 'Unassigned' ? 'Unassigned (no vehicle or driver)' : `Shift ${k}`}</b>
                <Tag color={k === 'Unassigned' ? 'red' : 'blue'}>{rows.length}</Tag>
              </Space>
            ),
            children: <Table size="small" rowKey="id" pagination={false} dataSource={rows} columns={columns as any} scroll={{ x: 'max-content' }} />,
          }))}
        />
      )}
      {actions.ui}
    </div>
  );
}

// ───────────── Schedule trips from templates ─────────────

const WEEKDAYS = [
  { value: 1, label: 'Mon' }, { value: 2, label: 'Tue' }, { value: 3, label: 'Wed' }, { value: 4, label: 'Thu' }, { value: 5, label: 'Fri' }, { value: 6, label: 'Sat' }, { value: 0, label: 'Sun' },
];

export function ScheduleTrip() {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const inv = useInvalidate();
  const [siteId, setSiteId] = useState<string>();
  const [mode, setMode] = useState<'single' | 'recurring'>('recurring');
  const [templateIds, setTemplateIds] = useState<string[]>(sp.get('template') ? [sp.get('template')!] : []);
  const [single, setSingle] = useState(dayjs().add(1, 'day').format('YYYY-MM-DD'));
  const [range, setRange] = useState<[string, string]>([dayjs().add(1, 'day').format('YYYY-MM-DD'), dayjs().add(7, 'day').format('YYYY-MM-DD')]);
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [skip, setSkip] = useState(true);
  const [busy, setBusy] = useState(false);
  const tpl = useQuery({ queryKey: ['templates-for-schedule', siteId], queryFn: async () => (await api.get('/r/route-templates', { params: { siteId, limit: 500, 'f.isActive': 'true' } })).data.rows as any[] });

  const run = async () => {
    setBusy(true);
    try {
      const body =
        mode === 'single'
          ? { templateIds, from: single, to: single, weekdays: [0, 1, 2, 3, 4, 5, 6], skipExisting: skip }
          : { templateIds, from: range[0], to: range[1], weekdays, skipExisting: skip };
      const { data } = await api.post('/trips/schedule', body);
      message.success(`${data.created} trip(s) created${data.skipped ? `, ${data.skipped} already existed` : ''}`);
      inv('trips');
      navigate(`/trips?from=${body.from}&to=${body.to}`);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageTitle title="Schedule Trip" />
      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Segmented value={mode} onChange={(v) => setMode(v as any)} options={[{ label: 'Single day', value: 'single' }, { label: 'Recurring', value: 'recurring' }]} />
          <Space wrap>
            <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 220 }} />
            {mode === 'single' ? (
              <DatePicker value={dayjs(single)} format={DATE_FMT} allowClear={false} onChange={(d) => d && setSingle(d.format('YYYY-MM-DD'))} />
            ) : (
              <DatePicker.RangePicker value={[dayjs(range[0]), dayjs(range[1])]} format={DATE_FMT} allowClear={false} onChange={(r) => r?.[0] && r[1] && setRange([r[0].format('YYYY-MM-DD'), r[1].format('YYYY-MM-DD')])} />
            )}
          </Space>
          {mode === 'recurring' && (
            <Space wrap>
              <Typography.Text>Run on:</Typography.Text>
              <Checkbox.Group value={weekdays} onChange={(v) => setWeekdays(v as number[])} options={WEEKDAYS} />
            </Space>
          )}
          <Space>
            <Switch checked={skip} onChange={setSkip} /> Skip dates that already have a trip from the same template
          </Space>
          <Table
            size="small"
            rowKey="id"
            loading={tpl.isLoading}
            pagination={false}
            scroll={{ y: 380, x: 'max-content' }}
            rowSelection={{ selectedRowKeys: templateIds, onChange: (k) => setTemplateIds(k as string[]) }}
            dataSource={tpl.data}
            columns={[
              { title: 'Template', dataIndex: 'name' },
              { title: 'Site', key: 's', render: (_, r: any) => r.site?.name },
              { title: 'Route', key: 'r', render: (_, r: any) => r.route?.name },
              { title: 'Type', dataIndex: 'tripType' },
              { title: 'Time', key: 't', render: (_, r: any) => `${r.startTime}–${r.endTime}` },
              { title: 'Vehicle', key: 'v', render: (_, r: any) => <VehicleNo value={r.vehicle?.regNo} /> },
              { title: 'Driver', key: 'd', render: (_, r: any) => r.driver?.fullName },
            ]}
          />
          <Alert type="info" showIcon message={`${templateIds.length} template(s) selected. Trips get the template's route, times, freeze KM, vehicle and driver; you can change them in Daily Planning.`} />
          <Button type="primary" icon={<CalendarOutlined />} disabled={!templateIds.length || (mode === 'recurring' && !weekdays.length)} loading={busy} onClick={run}>
            Create trips
          </Button>
        </Space>
      </Card>
    </div>
  );
}

// ───────────── Trip calendar ─────────────

export function TripCalendar() {
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [siteId, setSiteId] = useState<string>();
  const q = useQuery({ queryKey: ['trip-cal', month, siteId], queryFn: async () => (await api.get('/trips/calendar', { params: { month, siteId } })).data });
  return (
    <div>
      <PageTitle title="Trip Calendar" />
      <MonthlyGrid
        days={q.data?.days ?? []}
        rows={q.data?.rows ?? []}
        codes={TRIP_CALENDAR}
        loading={q.isFetching}
        rowHeader="Vehicle"
        exportName={`trip-calendar-${month}`}
        cellTip={(r, d) => {
          const c = r.cells[d];
          if (!c) return undefined;
          const label = TRIP_CALENDAR.find((x) => x.code === c.code)?.label;
          return `${label}${c.trips ? ` · ${c.ended}/${c.trips} trips · ${c.km} km` : ''}`;
        }}
        summary={[
          { key: 'e', label: 'Trips Entered', value: (r: any) => r.summary.entered, raw: (r: any) => r.summary.entered },
          { key: 'km', label: 'Total KM', value: (r: any) => formatIndianNumber(r.summary.km), raw: (r: any) => r.summary.km },
          { key: 'c', label: 'Trip Count', value: (r: any) => r.summary.ended, raw: (r: any) => r.summary.ended },
        ]}
        toolbar={
          <>
            <DatePicker picker="month" value={dayjs(month + '-01')} onChange={(d) => d && setMonth(d.format('YYYY-MM'))} format="MMM YYYY" allowClear={false} />
            <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 200 }} />
          </>
        }
      />
    </div>
  );
}

// ───────────── Master trip sheet ─────────────

export function MasterTripSheet() {
  const navigate = useNavigate();
  return (
    <ListPage
      resource="route-templates"
      basePath="/trips/master"
      headerExtra={
        <Button icon={<CalendarOutlined />} onClick={() => navigate('/trips/schedule')}>
          Schedule Template
        </Button>
      }
      rowActions={[{ key: 'sch', icon: <CalendarOutlined />, label: 'Schedule trips', onClick: (r) => navigate(`/trips/schedule?template=${r.id}`) }]}
    />
  );
}
export const RouteTemplateForm = () => <FormWizard resource="route-templates" basePath="/trips/master" />;

export { TileGrid, formatDateTime };
