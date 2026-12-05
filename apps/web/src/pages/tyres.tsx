import { HistoryOutlined, RetweetOutlined, SendOutlined, ToolOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, DatePicker, Descriptions, Drawer, Empty, Form, Input, InputNumber, Modal, Progress, Row, Select, Space, Table, Tabs, Tag, Timeline, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatINR, formatINRCompact, formatIndianNumber, TYRE_CONDITIONS } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { VehicleNo } from '../components/display';
import { DateInput, RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { MonthlyGrid } from '../components/MonthlyGrid';
import { PageTitle } from '../layout/AppShell';

const COND_COLOR: Record<string, string> = { GOOD: '#52c41a', FAIR: '#faad14', POOR: '#fa8c16', CRITICAL: '#f5222d', 'Not inspected': '#d9d9d9' };
const STATUS_COLOR: Record<string, string> = { IN_STOCK: 'cyan', DISTRIBUTED: 'blue', IN_USE: 'green', AT_RETREAD: 'orange', RETREADED: 'purple', SCRAPPED: 'red' };
const statusTag = (s: string) => <Tag color={STATUS_COLOR[s]}>{s.replace('_', ' ').toLowerCase()}</Tag>;

// ───────────── Dashboard ─────────────

export function TyreDashboard() {
  const q = useQuery({ queryKey: ['tyre-dash'], queryFn: async () => (await api.get('/tyres/dashboard')).data });
  const d = q.data;
  return (
    <div>
      <PageTitle title="Tyre Dashboard" />
      <TileGrid
        loading={q.isLoading}
        tiles={[
          { key: 't', label: 'Total', value: d?.kpis.total ?? 0, color: 'blue' },
          { key: 'u', label: 'In Use', value: d?.kpis.inUse ?? 0, color: 'green' },
          { key: 's', label: 'In Stock', value: d?.kpis.inStock ?? 0, color: 'cyan' },
          { key: 'a', label: 'At Retreader', value: d?.kpis.atRetread ?? 0, color: 'orange' },
          { key: 'r', label: 'Retreaded', value: d?.kpis.retreaded ?? 0, color: 'purple' },
          { key: 'x', label: 'Scrapped', value: d?.kpis.scrapped ?? 0, color: 'red' },
          { key: 'c', label: 'Avg cost / KM', value: d?.costPerKm.avg ? `₹${d.costPerKm.avg}` : '—', color: 'gold' },
        ]}
      />
      {d && (
        <Row gutter={[12, 12]}>
          <Col xs={24} xl={12}>
            <Card size="small" title="Status trend (6 months)">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={d.trend.map((t: any) => ({ ...t, m: dayjs(t.month + '-01').format('MMM') }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="m" /><YAxis allowDecimals={false} /><RTooltip /><Legend />
                  <Bar dataKey="purchased" name="Purchased" fill="#1677ff" />
                  <Bar dataKey="retreaded" name="Retreaded" fill="#722ed1" />
                  <Bar dataKey="scrapped" name="Scrapped" fill="#f5222d" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Cost trend">
              <ResponsiveContainer width="100%" height={230}>
                <LineChart data={d.trend.map((t: any) => ({ ...t, m: dayjs(t.month + '-01').format('MMM') }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="m" /><YAxis tickFormatter={(v) => formatINRCompact(v)} /><RTooltip formatter={(v: number) => formatINR(v)} /><Legend />
                  <Line dataKey="purchaseCost" name="Purchases" stroke="#1677ff" strokeWidth={2} />
                  <Line dataKey="retreadCost" name="Retreading" stroke="#fa8c16" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </Card>
          </Col>
          <Col xs={24} md={12} xl={8}>
            <Card size="small" title="Tread-wear condition (tyres in use)">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={d.condition} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85}>
                    {d.condition.map((c: any) => <Cell key={c.name} fill={COND_COLOR[c.name]} />)}
                  </Pie>
                  <RTooltip /><Legend />
                </PieChart>
              </ResponsiveContainer>
            </Card>
          </Col>
          <Col xs={24} md={12} xl={8}>
            <Card size="small" title="Allocation by position">
              <Table size="small" pagination={false} rowKey="position" dataSource={d.byPosition} columns={[{ title: 'Position', dataIndex: 'position' }, { title: 'Tyres', dataIndex: 'count', align: 'right' }]} />
            </Card>
          </Col>
          <Col xs={24} md={12} xl={8}>
            <Card size="small" title="Stock by size">
              <Table size="small" pagination={false} rowKey="size" dataSource={d.stockBySize} locale={{ emptyText: 'No stock' }} columns={[{ title: 'Size', dataIndex: 'size' }, { title: 'In stock', dataIndex: 'count', align: 'right' }]} />
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Top 5 tyre cost by vehicle">
              <Table size="small" pagination={false} rowKey="vehicle" dataSource={d.top5} columns={[
                { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                { title: 'Tyres', dataIndex: 'tyres', align: 'right' },
                { title: 'Cost', dataIndex: 'cost', align: 'right', render: (v: number) => formatINR(v) },
                { title: 'KM run', dataIndex: 'km', align: 'right', render: (v: number) => formatIndianNumber(v) },
                { title: '₹/KM', dataIndex: 'costPerKm', align: 'right' },
              ]} />
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Cost / KM — loss or benefit vs target (scrapped tyres)">
              <Table size="small" pagination={false} rowKey="tyre" dataSource={d.costPerKm.scrapped} locale={{ emptyText: 'No scrapped tyres yet' }} columns={[
                { title: 'Tyre', dataIndex: 'tyre' },
                { title: 'Run KM', dataIndex: 'runKm', align: 'right', render: (v: number) => formatIndianNumber(v) },
                { title: 'Target', dataIndex: 'targetKm', align: 'right', render: (v: number) => formatIndianNumber(v) },
                { title: 'Achieved', dataIndex: 'achievedPct', render: (v: number) => (v ? <Progress percent={Math.min(v, 100)} size="small" status={v < 90 ? 'exception' : 'success'} format={() => `${v}%`} /> : '—') },
                { title: '₹/KM', dataIndex: 'costPerKm', align: 'right' },
              ]} />
            </Card>
          </Col>
          <Col xs={24} md={12} xl={8}>
            <Card size="small" title="Recent retreads">
              <Table size="small" pagination={false} rowKey="id" dataSource={d.recentRetreads} columns={[{ title: 'Tyre', dataIndex: 'tyre' }, { title: 'Sent', dataIndex: 'sentDate', render: formatDate }, { title: 'Status', dataIndex: 'status' }, { title: 'Cost', dataIndex: 'cost', align: 'right', render: (v: number) => formatINR(v) }]} />
            </Card>
          </Col>
          <Col xs={24} md={12} xl={8}>
            <Card size="small" title="Recent scraps">
              <Table size="small" pagination={false} rowKey="id" dataSource={d.recentScraps} columns={[{ title: 'Tyre', dataIndex: 'tyre' }, { title: 'Date', dataIndex: 'scrapDate', render: formatDate }, { title: 'Run KM', dataIndex: 'runKm', align: 'right', render: (v: number) => formatIndianNumber(v) }]} />
            </Card>
          </Col>
          <Col xs={24} xl={8}>
            <Card size="small" title="Vendor invoices & pending">
              <Table size="small" pagination={false} rowKey="vendor" dataSource={d.vendors} columns={[{ title: 'Vendor', dataIndex: 'vendor' }, { title: 'Invoices', dataIndex: 'invoices', align: 'right' }, { title: 'Total', dataIndex: 'total', align: 'right', render: (v: number) => formatINRCompact(v) }, { title: 'Pending', dataIndex: 'pending', align: 'right', render: (v: number) => <span style={{ color: v ? '#cf1322' : undefined }}>{formatINR(v)}</span> }]} />
            </Card>
          </Col>
        </Row>
      )}
    </div>
  );
}

// ───────────── Inspection calendar ─────────────

export function TyreCalendar() {
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [vehicleId, setVehicle] = useState<string>();
  const q = useQuery({ queryKey: ['tyre-cal', month, vehicleId], queryFn: async () => (await api.get('/tyres/calendar', { params: { month, vehicleId } })).data });
  return (
    <div>
      <PageTitle title="Tyre Inspection Calendar" />
      <MonthlyGrid
        days={q.data?.days ?? []}
        rows={q.data?.rows ?? []}
        codes={q.data?.codes ?? []}
        loading={q.isFetching}
        rowHeader="Tyre"
        exportName={`tyre-inspections-${month}`}
        cellTip={(r, d) => {
          const c = r.cells[d];
          return c ? `${c.code} · tread ${c.treadMm} mm · ${c.psi} PSI${c.remarks ? ' · ' + c.remarks : ''}` : 'No inspection';
        }}
        summary={[
          { key: 'i', label: 'Inspections', value: (r: any) => r.summary.inspections, raw: (r: any) => r.summary.inspections },
          { key: 'c', label: 'Cost', value: (r: any) => formatINR(r.summary.cost), raw: (r: any) => r.summary.cost },
          { key: 't', label: 'Avg Tread mm', value: (r: any) => r.summary.avgTread ?? '—', raw: (r: any) => r.summary.avgTread ?? '' },
          { key: 'p', label: 'Avg PSI', value: (r: any) => r.summary.avgPsi ?? '—', raw: (r: any) => r.summary.avgPsi ?? '' },
        ]}
        toolbar={
          <>
            <DatePicker picker="month" value={dayjs(month + '-01')} onChange={(d) => d && setMonth(d.format('YYYY-MM'))} format="MMM YYYY" allowClear={false} />
            <RefSelect resource="vehicles" value={vehicleId} onChange={setVehicle} placeholder="All vehicles" style={{ width: 180 }} />
          </>
        }
      />
    </div>
  );
}

// ───────────── Purchase / items / retread / scrap ─────────────

export function TyrePurchaseList() {
  const navigate = useNavigate();
  return <ListPage resource="tyres" basePath="/tyres" render={{ status: (r) => statusTag(r.status), currentVehicle: (r) => (r.currentVehicle ? <VehicleNo value={r.currentVehicle} /> : r.location ?? '—') }} headerExtra={<Button onClick={() => navigate('/tyres/items')}>Inventory items</Button>} />;
}
export const TyrePurchaseForm = () => <FormWizard resource="tyres" basePath="/tyres" />;
export const TyreItemsList = () => <ListPage resource="tyre-items" basePath="/tyres/items" title="Tyre Inventory Items" />;
export const TyreItemForm = () => <FormWizard resource="tyre-items" basePath="/tyres/items" />;
export const TyreRetreadList = () => <ListPage resource="tyre-retreads" basePath="/tyres/retread" />;
export const TyreRetreadForm = () => <FormWizard resource="tyre-retreads" basePath="/tyres/retread" />;
export const TyreScrapList = () => <ListPage resource="tyre-scraps" basePath="/tyres/scrap" />;
export const TyreScrapForm = () => <FormWizard resource="tyre-scraps" basePath="/tyres/scrap" />;

/** Stock tyres (in stock / distributed / retreaded) for pickers */
function useStockTyres() {
  return useQuery({
    queryKey: ['stock-tyres'],
    queryFn: async () => ((await api.get('/r/tyres', { params: { limit: 1000 } })).data.rows as any[]).filter((t) => ['IN_STOCK', 'DISTRIBUTED', 'RETREADED'].includes(t.status)),
  });
}
const tyreLabel = (t: any) => `${t.tyreUid} · ${t.item?.brand} ${t.item?.size} · ${t.tyreNumber}${t.status !== 'IN_STOCK' ? ` (${t.status.toLowerCase()})` : ''}`;

// ───────────── Distribution (single / bulk) ─────────────

export function TyreDistribution() {
  const { message } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const stock = useStockTyres();
  const [form] = Form.useForm();
  const level = Form.useWatch('level', form) ?? 'SITE';
  const [busy, setBusy] = useState(false);
  const target = { BRANCH: 'branches', ZONE: 'zones', SITE: 'sites', ROUTE: 'routes' }[level as string] ?? 'sites';
  return (
    <div>
      {can('tyres.distribution', 'add') && (
        <Card title="Distribute tyres" size="small" style={{ marginBottom: 12 }}>
          <Form form={form} layout="vertical" initialValues={{ level: 'SITE', handoverDate: dayjs().format('YYYY-MM-DD') }}
            onFinish={async (v) => {
              setBusy(true);
              try {
                const { data } = await api.post('/tyres/distribute', v);
                message.success(`${data.distributed} tyre(s) distributed · batch ${data.batchRef}`);
                form.resetFields(['tyreIds', 'targetId']);
                stock.refetch();
                inv('tyre-distributions');
                inv('tyres');
              } catch (e) {
                message.error(errMsg(e));
              } finally {
                setBusy(false);
              }
            }}>
            <Row gutter={12}>
              <Col xs={24} lg={12}>
                <Form.Item name="tyreIds" label="Tyres (one or many)" rules={[{ required: true, message: 'Pick at least one tyre' }]}>
                  <Select mode="multiple" showSearch optionFilterProp="label" loading={stock.isLoading} options={(stock.data ?? []).map((t) => ({ value: t.id, label: tyreLabel(t) }))} placeholder="Stock tyres" />
                </Form.Item>
              </Col>
              <Col xs={12} lg={4}>
                <Form.Item name="level" label="Level"><Select options={[{ value: 'ZONE', label: 'Zone' }, { value: 'SITE', label: 'Site' }, { value: 'ROUTE', label: 'Route' }, { value: 'BRANCH', label: 'Branch' }]} onChange={() => form.setFieldValue('targetId', undefined)} /></Form.Item>
              </Col>
              <Col xs={12} lg={8}>
                <Form.Item name="targetId" label="Distribute to" rules={[{ required: true }]}><RefSelect key={target} resource={target} /></Form.Item>
              </Col>
              <Col xs={12} lg={6}><Form.Item name="handoverDate" label="Handover date" rules={[{ required: true }]}><DateInput /></Form.Item></Col>
              <Col xs={12} lg={6}><Form.Item name="handoverBy" label="Handover by"><Input /></Form.Item></Col>
              <Col xs={12} lg={6}><Form.Item name="handoverTo" label="Handover to"><Input /></Form.Item></Col>
              <Col xs={12} lg={6}><Form.Item name="reason" label="Reason"><Input placeholder="Site buffer stock" /></Form.Item></Col>
              <Col span={24}><Form.Item name="notes" label="Notes"><Input.TextArea rows={1} /></Form.Item></Col>
            </Row>
            <Button type="primary" htmlType="submit" icon={<SendOutlined />} loading={busy}>Distribute</Button>
          </Form>
        </Card>
      )}
      <ListPage resource="tyre-distributions" basePath="/tyres/distribution" title="Distribution history" hideAdd />
    </div>
  );
}

// ───────────── Allocation: axle diagram ─────────────

function Slot({ p, onClick, picked }: { p: any; onClick: () => void; picked?: boolean }) {
  const a = p.allocation;
  const cond = a?.lastInspection?.condition;
  return (
    <div onClick={onClick} style={{ cursor: 'pointer', width: 128, minHeight: 92, border: `2px solid ${picked ? '#1677ff' : a ? COND_COLOR[cond ?? 'Not inspected'] : '#d9d9d9'}`, borderStyle: a ? 'solid' : 'dashed', borderRadius: 10, padding: 8, background: picked ? '#e6f4ff' : a ? '#fff' : '#fafafa' }}>
      <div style={{ fontSize: 11, color: '#8c8c8c' }}>{p.label}</div>
      {a ? (
        <>
          <div style={{ fontWeight: 700 }}>{a.tyre.tyreUid}</div>
          <div style={{ fontSize: 11 }}>{a.tyre.brand} · {a.tyre.size}</div>
          <div style={{ fontSize: 11 }}>{formatIndianNumber(a.kmRun)} km run{a.tyre.targetKm ? ` / ${formatIndianNumber(a.tyre.targetKm)}` : ''}</div>
          {a.lastInspection && <Tag color={COND_COLOR[cond]} style={{ marginTop: 2, fontSize: 10 }}>{cond} · {a.lastInspection.treadMm} mm</Tag>}
        </>
      ) : (
        <Typography.Text type="secondary">Empty — click to fit</Typography.Text>
      )}
    </div>
  );
}

export function TyreAllocation() {
  const { message } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const [vehicleId, setVehicle] = useState<string>();
  const [rotate, setRotate] = useState<string[] | null>(null);
  const [fit, setFit] = useState<any>();
  const [act, setAct] = useState<any>();
  const [form] = Form.useForm();
  const stock = useStockTyres();
  const q = useQuery({ queryKey: ['axle', vehicleId], enabled: !!vehicleId, queryFn: async () => (await api.get(`/tyres/vehicle/${vehicleId}`)).data });
  const d = q.data;
  const by = (p: string) => d?.positions.find((x: any) => x.position === p);
  const refresh = () => {
    q.refetch();
    stock.refetch();
    inv('tyres');
    inv('tyre-allocations');
  };
  const click = (p: any) => {
    if (!can('tyres.allocation', 'edit')) return;
    if (rotate) {
      const next = rotate.includes(p.position) ? rotate.filter((x) => x !== p.position) : [...rotate, p.position].slice(-2);
      setRotate(next);
      return;
    }
    form.resetFields();
    form.setFieldsValue({ date: dayjs().format('YYYY-MM-DD'), km: d.vehicle.currentOdometer });
    if (p.allocation) setAct(p);
    else setFit(p);
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      message.success(ok);
      setFit(undefined);
      setAct(undefined);
      refresh();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const wheels = d?.positions.length === 7;
  return (
    <div>
      <PageTitle title="Tyre Allocation" />
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <RefSelect resource="vehicles" value={vehicleId} onChange={(v) => { setVehicle(v ?? undefined); setRotate(null); }} placeholder="Select vehicle" style={{ width: 220 }} />
          {d && <Tag>Odometer {formatIndianNumber(d.vehicle.currentOdometer)} km</Tag>}
          {d && can('tyres.allocation', 'edit') && (rotate ? (
            <>
              <Typography.Text>Pick two positions to swap ({rotate.length}/2)</Typography.Text>
              <Button type="primary" disabled={rotate.length !== 2} onClick={() => run(() => api.post('/tyres/rotate', { vehicleId, date: dayjs().format('YYYY-MM-DD'), km: d.vehicle.currentOdometer, swaps: [{ from: rotate[0], to: rotate[1] }] }), 'Tyres rotated').then(() => setRotate([]))}>Swap</Button>
              <Button onClick={() => setRotate(null)}>Done</Button>
            </>
          ) : <Button icon={<RetweetOutlined />} onClick={() => setRotate([])}>Rotate tyres</Button>)}
        </Space>
      </Card>
      {!vehicleId ? (
        <Card><Empty description="Select a vehicle to see its axle diagram" /></Card>
      ) : !d ? (
        <Card loading />
      ) : (
        <Row gutter={12}>
          <Col xs={24} xl={14}>
            <Card title={<Space><VehicleNo value={d.vehicle.regNo} />{d.vehicle.vehicleType}</Space>} size="small">
              <div style={{ overflowX: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 12, width: 'max-content', margin: '0 auto' }}>
                <Typography.Text type="secondary">▲ Front</Typography.Text>
                <div style={{ display: 'flex', gap: wheels ? 160 : 90 }}>
                  {['FL', 'FR'].map((p) => <Slot key={p} p={by(p)} onClick={() => click(by(p))} picked={rotate?.includes(p)} />)}
                </div>
                <div style={{ width: 8, height: 40, background: '#d9d9d9', borderRadius: 4 }} />
                <div style={{ display: 'flex', gap: 10 }}>
                  {(wheels ? ['RLO', 'RLI'] : ['RLO']).map((p) => <Slot key={p} p={by(p)} onClick={() => click(by(p))} picked={rotate?.includes(p)} />)}
                  <div style={{ width: wheels ? 20 : 90 }} />
                  {(wheels ? ['RRI', 'RRO'] : ['RRO']).map((p) => <Slot key={p} p={by(p)} onClick={() => click(by(p))} picked={rotate?.includes(p)} />)}
                </div>
                <Typography.Text type="secondary">Rear</Typography.Text>
                <Slot p={by('STEPNEY')} onClick={() => click(by('STEPNEY'))} picked={rotate?.includes('STEPNEY')} />
              </div>
              </div>
            </Card>
          </Col>
          <Col xs={24} xl={10}>
            <Card size="small" title="Legend">
              <Space wrap>{Object.entries(COND_COLOR).map(([k, c]) => <Tag key={k} color={c}>{k}</Tag>)}</Space>
              <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
                Click an empty position to fit a stock tyre. Click a fitted tyre to inspect or remove it. Use Rotate to swap two positions — each move closes the old fitment and starts a new one at the current odometer, so running KM stays exact.
              </Typography.Paragraph>
            </Card>
          </Col>
        </Row>
      )}

      <Modal open={!!fit} onCancel={() => setFit(undefined)} title={fit && `Fit tyre at ${fit.label}`}
        onOk={async () => {
          const v = await form.validateFields();
          run(() => api.post('/r/tyre-allocations', { tyreId: v.tyreId, vehicleId, position: fit.position, allotDate: v.date, fitmentKm: v.km, notes: v.notes }), 'Tyre fitted');
        }}>
        <Form form={form} layout="vertical">
          <Form.Item name="tyreId" label="Tyre" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={(stock.data ?? []).map((t) => ({ value: t.id, label: tyreLabel(t) }))} /></Form.Item>
          <Form.Item name="date" label="Allotment date" rules={[{ required: true }]}><DateInput /></Form.Item>
          <Form.Item name="km" label="Fitment KM (odometer)" rules={[{ required: true }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="notes" label="Notes"><Input /></Form.Item>
        </Form>
      </Modal>

      <Modal open={!!act} onCancel={() => setAct(undefined)} footer={null} title={act && `${act.label} · ${act.allocation.tyre.tyreUid}`}>
        {act && (
          <Tabs items={[
            {
              key: 'i', label: 'Inspect',
              children: (
                <Form layout="vertical" onFinish={(v) => run(() => api.post('/r/tyre-inspections', { tyreId: act.allocation.tyre.id, vehicleId, inspectDate: v.date ?? dayjs().format('YYYY-MM-DD'), odometer: d.vehicle.currentOdometer, treadMm: v.treadMm, pressurePsi: v.psi, condition: v.condition, remarks: v.remarks }), 'Inspection saved')}>
                  <Space wrap>
                    <Form.Item name="treadMm" label="Tread (mm)" rules={[{ required: true }]}><InputNumber min={0} max={30} /></Form.Item>
                    <Form.Item name="psi" label="Pressure (PSI)"><InputNumber min={0} max={200} /></Form.Item>
                    <Form.Item name="condition" label="Condition" rules={[{ required: true }]}><Select style={{ width: 130 }} options={TYRE_CONDITIONS} /></Form.Item>
                  </Space>
                  <Form.Item name="remarks" label="Remarks"><Input /></Form.Item>
                  <Button type="primary" htmlType="submit">Save inspection</Button>
                </Form>
              ),
            },
            {
              key: 'r', label: 'Remove',
              children: (
                <Form layout="vertical" initialValues={{ date: dayjs().format('YYYY-MM-DD'), km: d.vehicle.currentOdometer, reason: 'PUNCTURE' }} onFinish={(v) => run(() => api.post(`/tyres/allocations/${act.allocation.id}/remove`, v), 'Tyre removed to stock')}>
                  <Alert type="info" showIcon style={{ marginBottom: 12 }} message="To retread or scrap, record it on the Retreading / Scrap pages — the fitment is closed automatically." />
                  <Form.Item name="date" label="Removal date" rules={[{ required: true }]}><DateInput /></Form.Item>
                  <Form.Item name="km" label="Removal KM" rules={[{ required: true }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
                  <Form.Item name="reason" label="Reason" rules={[{ required: true }]}><Select options={['PUNCTURE', 'DAMAGE', 'TRANSFER', 'OTHER'].map((x) => ({ value: x, label: x.toLowerCase() }))} /></Form.Item>
                  <Button danger htmlType="submit">Remove tyre</Button>
                </Form>
              ),
            },
          ]} />
        )}
      </Modal>
    </div>
  );
}

// ───────────── Status maintenance ─────────────

function TyreHistory({ id, onClose }: { id?: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['tyre-history', id], enabled: !!id, queryFn: async () => (await api.get(`/tyres/${id}/history`)).data });
  const t = q.data;
  return (
    <Drawer open={!!id} onClose={onClose} width={Math.min(820, window.innerWidth)} title={t && `${t.tyreUid} · ${t.item.brand} ${t.item.size}`} loading={q.isLoading}>
      {t && (
        <>
          <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }} items={[
            { key: 's', label: 'Status', children: statusTag(t.status) },
            { key: 'n', label: 'Tyre number', children: t.tyreNumber },
            { key: 'k', label: 'Running KM', children: `${formatIndianNumber(t.runningKm)}${t.targetKm ? ` of ${formatIndianNumber(t.targetKm)} target` : ''}` },
            { key: 'p', label: 'Purchase', children: `${formatDate(t.purchaseDate)} · ${formatINR(t.price)} · ${t.vendor?.name ?? ''}` },
            { key: 'r', label: 'Retreads', children: t.retreadCount },
            { key: 't', label: 'Target', children: t.targetPct !== null ? <Progress percent={Math.min(t.targetPct, 100)} size="small" format={() => `${t.targetPct}%`} /> : '—' },
          ]} />
          <Tabs style={{ marginTop: 12 }} items={[
            {
              key: 'a', label: `Fitments & rotations (${t.allocations.length})`,
              children: (
                <Timeline items={[...t.allocations].reverse().map((a: any) => ({
                  color: a.removedAt ? 'gray' : 'green',
                  children: <div><b>{a.vehicle}</b> · {a.position} · fitted {formatDate(a.allotDate)} at {formatIndianNumber(a.fitmentKm)} km{a.removedAt ? ` · removed ${formatDate(a.removedAt)} (${String(a.removalReason ?? '').toLowerCase()})` : ' · on vehicle now'} · <b>{formatIndianNumber(a.kmRun)} km</b></div>,
                }))} />
              ),
            },
            {
              key: 'i', label: `Inspections (${t.inspections.length})`,
              children: <Table size="small" rowKey="id" pagination={false} dataSource={t.inspections} columns={[{ title: 'Date', dataIndex: 'inspectDate', render: formatDate }, { title: 'Odometer', dataIndex: 'odometer', render: (v: number) => formatIndianNumber(v) }, { title: 'Tread mm', dataIndex: 'treadMm' }, { title: 'PSI', dataIndex: 'pressurePsi' }, { title: 'Condition', dataIndex: 'condition', render: (c: string) => <Tag color={COND_COLOR[c]}>{c}</Tag> }, { title: 'Remarks', dataIndex: 'remarks' }]} />,
            },
            {
              key: 'r', label: 'Retread / distribution',
              children: (
                <>
                  <Table size="small" rowKey="id" pagination={false} dataSource={t.retreads} locale={{ emptyText: 'Never retreaded' }} columns={[{ title: 'Sent', dataIndex: 'sentDate', render: formatDate }, { title: 'Retreader', key: 'v', render: (_: any, r: any) => r.vendor?.name }, { title: 'Status', dataIndex: 'status' }, { title: 'Received', dataIndex: 'receivedDate', render: formatDate }, { title: 'Cost', dataIndex: 'cost', render: (v: number) => formatINR(v) }]} />
                  <Table style={{ marginTop: 12 }} size="small" rowKey="id" pagination={false} dataSource={t.distributions} locale={{ emptyText: 'Not distributed' }} columns={[{ title: 'Date', dataIndex: 'handoverDate', render: formatDate }, { title: 'To', dataIndex: 'targetName' }, { title: 'By', dataIndex: 'handoverBy' }, { title: 'Reason', dataIndex: 'reason' }]} />
                </>
              ),
            },
          ]} />
        </>
      )}
    </Drawer>
  );
}

export function TyreStatus() {
  const [hist, setHist] = useState<string>();
  return (
    <>
      <Tabs items={[
        { key: 't', label: 'Running KM by tyre', children: <ListPage resource="tyres" basePath="/tyres" title="Tyre Status" hideAdd baseParams={{ status: 'IN_USE' }} render={{ status: (r) => statusTag(r.status), currentVehicle: (r) => (r.currentVehicle ? <VehicleNo value={r.currentVehicle} /> : '—') }} rowActions={[{ key: 'h', icon: <HistoryOutlined />, label: 'History (fitments, inspections, rotations)', onClick: (r) => setHist(r.id) }]} /> },
        { key: 'i', label: 'Inspections', children: <ListPage resource="tyre-inspections" basePath="/tyres/inspections" render={{ condition: (r) => <Tag color={COND_COLOR[r.condition]}>{r.condition}</Tag> }} /> },
        { key: 'a', label: 'Fitment history', children: <ListPage resource="tyre-allocations" basePath="/tyres/allocations" hideAdd /> },
      ]} />
      <TyreHistory id={hist} onClose={() => setHist(undefined)} />
    </>
  );
}
export const TyreInspectionForm = () => <FormWizard resource="tyre-inspections" basePath="/tyres/status" />;
export { ToolOutlined };
