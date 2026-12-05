import { CalculatorOutlined, CloudDownloadOutlined, CloudUploadOutlined, PlusOutlined, SaveOutlined, SyncOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, DatePicker, Empty, InputNumber, Row, Segmented, Select, Space, Table, Tabs, Tag, Tree, Typography, Upload } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatINR, formatINRCompact, formatIndianNumber } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { DATE_FMT, VehicleNo } from '../components/display';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

const RAG: Record<string, string> = { GREEN: 'success', AMBER: 'warning', RED: 'error' };
const ragTag = (r?: string | null) => (r ? <Tag color={RAG[r]}>{r}</Tag> : <Tag>—</Tag>);
const money = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatINR(v));

// ───────────── Contracts ─────────────

export function ContractsList() {
  const s = useQuery({ queryKey: ['contract-summary'], queryFn: async () => (await api.get('/contracts/summary')).data });
  return (
    <ListPage
      resource="contracts"
      basePath="/contracts"
      attachmentEntity="Contract"
      docTypes={['Signed contract', 'Work order', 'Rate annexure']}
      toolbar={<TileGrid tiles={[{ key: 'v', label: 'Vehicles Assigned', value: s.data?.vehiclesAssigned ?? '…', color: 'gold' }, { key: 'r', label: 'Routes', value: s.data?.routes ?? '…', color: 'magenta' }]} />}
      render={{ status: (r) => <Tag color={r.status === 'ACTIVE' ? 'success' : r.status === 'DRAFT' ? 'default' : 'error'}>{r.status}</Tag> }}
    />
  );
}
export const ContractForm = () => <FormWizard resource="contracts" basePath="/contracts" attachmentEntity="Contract" docTypes={['Signed contract', 'Work order', 'Rate annexure']} />;

// ───────────── Budget plans ─────────────

function usePlans() {
  return useQuery({ queryKey: ['budget-plans'], queryFn: async () => (await api.get('/r/budget-plans', { params: { limit: 100, sort: 'year', dir: 'desc' } })).data.rows as any[] });
}
function PlanPicker({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const plans = usePlans();
  const navigate = useNavigate();
  useEffect(() => {
    if (!value && plans.data?.length) onChange(plans.data[0].id);
  }, [plans.data, value, onChange]);
  return (
    <Space>
      <Select value={value} onChange={onChange} style={{ width: 240 }} loading={plans.isLoading} placeholder="Budget plan"
        options={(plans.data ?? []).map((p) => ({ value: p.id, label: `${p.name} · ${dayjs(`${p.year}-${String(p.month).padStart(2, '0')}-01`).format('MMM YYYY')}${p.status === 'FINAL' ? ' · final' : ''}` }))} />
      <Button icon={<PlusOutlined />} onClick={() => navigate('/budget/plans/new')}>New plan</Button>
    </Space>
  );
}
export const BudgetPlanForm = () => <FormWizard resource="budget-plans" basePath="/budget/matrix" />;

type Num = number | null;
const INPUT_GROUPS: { title: string; cols: [string, string][] }[] = [
  { title: 'Operating days & KM', cols: [['freezeKm', 'Freeze KM'], ['operatingDays', 'Days'], ['billingKm', 'Billing KM'], ['limitKm', 'Limit KM']] },
  { title: 'Billing & revenue', cols: [['rent', 'Rent'], ['extraKmRate', 'Extra KM ₹'], ['extraHrsAmount', 'Extra hrs'], ['fuelRevision', 'Fuel rev.'], ['tollAmount', 'Toll']] },
  { title: 'Target', cols: [['targetMarginPct', 'Margin %']] },
  { title: 'Fuel & mileage', cols: [['mileageKmpl', 'km/L'], ['fuelRate', '₹/L']] },
  { title: 'Maintenance & spares', cols: [['maintenanceCost', 'Maintenance'], ['tyreCost', 'Tyres']] },
  { title: 'Crew salary', cols: [['driverSalary', 'Driver'], ['helperSalary', 'Helper']] },
  { title: 'Fixed overheads & statutory', cols: [['emiAmount', 'EMI'], ['insuranceMonthly', 'Insurance'], ['taxPermitMonthly', 'Tax/permit'], ['overheads', 'Overheads']] },
];

export function BudgetMatrix() {
  const { message } = App.useApp();
  const { can } = useAuth();
  const [planId, setPlanId] = useState<string>();
  const [edits, setEdits] = useState<Record<string, Record<string, Num>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['budget-rows', planId], enabled: !!planId, queryFn: async () => (await api.get(`/budget/plans/${planId}/rows`)).data });
  const editable = can('budget.matrix', 'edit') && q.data?.plan.status !== 'FINAL';
  const dirty = Object.keys(edits).length;
  const act = async (label: string, fn: () => Promise<any>, ok: (d: any) => string) => {
    setBusy(label);
    try {
      const { data } = await fn();
      message.success(ok(data));
      setEdits({});
      q.refetch();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };
  const val = (r: any, k: string) => (edits[r.id]?.[k] !== undefined ? edits[r.id][k] : r[k]);
  const numCol = (k: string, t: string) => ({
    title: t, key: k, width: 96, align: 'right' as const,
    render: (_: any, r: any) => editable ? <InputNumber size="small" value={val(r, k)} onChange={(v) => setEdits((e) => ({ ...e, [r.id]: { ...e[r.id], [k]: v as Num } }))} style={{ width: 88 }} controls={false} /> : formatIndianNumber(r[k]),
  });
  const out = (k: string, t: string, isMoney = true) => ({ title: t, dataIndex: k, key: k, width: 100, align: 'right' as const, render: (v: number) => (isMoney ? money(v) : v === null || v === undefined ? '—' : `${v}%`) });
  const rows = q.data?.rows ?? [];
  const tot = (k: string) => rows.reduce((s: number, r: any) => s + Number(r[k] ?? 0), 0);
  return (
    <div>
      <PageTitle title="Fleet Budget Matrix" extra={<PlanPicker value={planId} onChange={(id) => { setPlanId(id); setEdits({}); }} />} />
      {planId && (
        <Card size="small" style={{ marginBottom: 12 }}>
          <Space wrap>
            {editable && <Button icon={<ThunderboltOutlined />} loading={busy === 'g'} onClick={() => act('g', () => api.post(`/budget/plans/${planId}/generate`), (d) => `${d.created} row(s) generated from routes, contracts and history`)}>Generate rows</Button>}
            {editable && <Button type="primary" icon={<SaveOutlined />} disabled={!dirty} loading={busy === 's'} onClick={() => act('s', () => api.put(`/budget/plans/${planId}/rows`, { rows: Object.entries(edits).map(([id, v]) => ({ id, ...v })) }), () => 'Plan saved')}>Save Plan{dirty ? ` (${dirty})` : ''}</Button>}
            {editable && <Button icon={<CalculatorOutlined />} loading={busy === 'r'} onClick={() => act('r', () => api.post(`/budget/plans/${planId}/recalculate`), (d) => `${d.recalculated} row(s) recalculated`)}>Recalculate</Button>}
            {can('budget.matrix', 'edit') && <Button icon={<SyncOutlined />} loading={busy === 'y'} onClick={() => act('y', () => api.post(`/budget/plans/${planId}/sync`), (d) => `Actuals synced for ${d.synced} row(s)`)}>Sync from live data</Button>}
            {can('budget.matrix', 'export') && <Button icon={<CloudDownloadOutlined />} onClick={() => download(`/budget/plans/${planId}/export`, {}, 'budget.xlsx')}>Export Excel</Button>}
            {editable && (
              <Upload accept=".xlsx" showUploadList={false} beforeUpload={(file) => { const fd = new FormData(); fd.append('file', file); act('i', () => api.post(`/budget/plans/${planId}/import`, fd), (d) => `${d.updated} row(s) imported`); return false; }}>
                <Button icon={<CloudUploadOutlined />}>Import Excel</Button>
              </Upload>
            )}
            {q.data?.plan.status === 'FINAL' && <Tag color="purple">Final — read only</Tag>}
          </Space>
        </Card>
      )}
      {planId && (
        <TileGrid tiles={[
          { key: 'r', label: 'Budget revenue', value: formatINRCompact(tot('totalRevenue')), color: 'blue' },
          { key: 'c', label: 'Budget cost', value: formatINRCompact(tot('totalCost')), color: 'orange' },
          { key: 'p', label: 'Budget profit', value: formatINRCompact(tot('budgetProfit')), sub: tot('totalRevenue') ? `${Math.round((tot('budgetProfit') / tot('totalRevenue')) * 1000) / 10}% margin` : '', color: tot('budgetProfit') < 0 ? 'red' : 'green' },
          { key: 'a', label: 'Actual profit (to date)', value: formatINRCompact(tot('actualProfit')), sub: rows.some((r: any) => r.syncedAt) ? 'synced' : 'press Sync from live data', color: 'purple' },
        ]} />
      )}
      <Card size="small">
        {!planId ? <Empty description="Create a budget plan to start" /> : !rows.length && !q.isLoading ? (
          <Empty description='No rows yet — press "Generate rows" to create one per route from contracts, fuel, maintenance, loans and salaries.' />
        ) : (
          <Table
            size="small"
            bordered
            rowKey="id"
            loading={q.isFetching}
            dataSource={rows}
            pagination={false}
            scroll={{ x: 'max-content', y: 'calc(100vh - 380px)' }}
            columns={[
              { title: 'Route & asset', fixed: 'left', children: [
                { title: 'Site', dataIndex: 'site', width: 130, fixed: 'left' },
                { title: 'Route', dataIndex: 'routeLabel', width: 170, fixed: 'left', ellipsis: true },
                { title: 'Vehicle', dataIndex: 'vehicleNo', width: 120, render: (v: string) => <VehicleNo value={v} /> },
              ] },
              ...INPUT_GROUPS.map((g) => ({ title: g.title, children: g.cols.map(([k, t]) => numCol(k, t)) })),
              { title: 'Budget output', children: [out('extraKmAmount', 'Extra KM ₹'), out('totalRevenue', 'Revenue'), out('fuelCost', 'Fuel cost'), out('totalCost', 'Total cost'), out('budgetProfit', 'Profit'), out('budgetMarginPct', 'Margin', false)] },
              { title: 'Actuals (to date)', children: [
                { title: 'KM', dataIndex: 'actualKm', width: 80, align: 'right', render: (v: number) => formatIndianNumber(v) },
                out('actualRevenue', 'Revenue'), out('actualCost', 'Cost'), out('actualProfit', 'Profit'), out('actualMarginPct', 'Margin', false),
                { title: 'RAG', dataIndex: 'rag', width: 80, render: ragTag },
              ] },
            ] as any}
          />
        )}
      </Card>
    </div>
  );
}

export function BudgetComparison() {
  const [planId, setPlanId] = useState<string>();
  const [level, setLevel] = useState('zone');
  const [rolling, setRolling] = useState('1');
  const q = useQuery({ queryKey: ['budget-cmp', planId, level, rolling], enabled: !!planId, queryFn: async () => (await api.get('/budget/comparison', { params: { planId, level, rolling } })).data });
  const rows = q.data?.rows ?? [];
  return (
    <div>
      <PageTitle title="Budget Comparison" extra={<PlanPicker value={planId} onChange={setPlanId} />} />
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <Segmented value={level} onChange={(v) => setLevel(v as string)} options={['zone', 'branch', 'site', 'route', 'vehicle'].map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))} />
          <Segmented value={rolling} onChange={(v) => setRolling(v as string)} options={[{ value: '1', label: 'Current month' }, { value: '3', label: '3-month rolling' }]} />
          {q.data && rolling === '1' && q.data.prorate < 1 && <Typography.Text type="secondary">Budget pro-rated to {Math.round(q.data.prorate * 100)}% of the month (month in progress)</Typography.Text>}
        </Space>
      </Card>
      {!rows.length && !q.isLoading ? <Card><Empty description="No budget rows yet — generate them in the Budget Matrix, then Sync from live data." /></Card> : (
        <>
          <Card size="small" title="Profit: budget vs actual" style={{ marginBottom: 12 }}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={rows.slice(0, 25)}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" interval={0} tick={{ fontSize: 11 }} /><YAxis tickFormatter={(v) => formatINRCompact(v)} /><RTooltip formatter={(v: number) => formatINR(v)} /><Legend />
                <Bar dataKey="budgetProfit" name="Budget profit" fill="#91caff" /><Bar dataKey="actualProfit" name="Actual profit" fill="#1677ff" />
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card size="small">
            <Table size="small" bordered rowKey="name" loading={q.isFetching} dataSource={rows} pagination={false} scroll={{ x: 'max-content' }}
              columns={[
                { title: level[0].toUpperCase() + level.slice(1), dataIndex: 'name', fixed: 'left', render: (v: string) => (level === 'vehicle' ? <VehicleNo value={v} /> : v) },
                { title: 'Units', dataIndex: 'units', align: 'right' },
                { title: 'Revenue', children: [{ title: 'Budget', dataIndex: 'budgetRevenue', align: 'right', render: money }, { title: 'Actual', dataIndex: 'actualRevenue', align: 'right', render: money }, { title: 'Variance', dataIndex: 'revenueVariance', align: 'right', render: (v: number) => <span style={{ color: v < 0 ? '#cf1322' : '#389e0d' }}>{money(v)}</span> }] },
                { title: 'Cost', children: [{ title: 'Budget', dataIndex: 'budgetCost', align: 'right', render: money }, { title: 'Actual', dataIndex: 'actualCost', align: 'right', render: money }, { title: 'Variance', dataIndex: 'costVariance', align: 'right', render: (v: number) => <span style={{ color: v < 0 ? '#cf1322' : '#389e0d' }}>{money(v)}</span> }] },
                { title: 'Profit', children: [{ title: 'Budget', dataIndex: 'budgetProfit', align: 'right', render: money }, { title: 'Actual', dataIndex: 'actualProfit', align: 'right', render: money }, { title: 'Variance', dataIndex: 'profitVariance', align: 'right', render: (v: number) => <span style={{ color: v < 0 ? '#cf1322' : '#389e0d' }}>{money(v)}</span> }] },
                { title: 'Target margin', dataIndex: 'targetMarginPct', align: 'right', render: (v: number) => `${v}%` },
                { title: 'Realised margin', dataIndex: 'realisedMarginPct', align: 'right', render: (v: number) => (v === null ? '—' : `${v}%`) },
                { title: 'Cost / KM', dataIndex: 'costPerKm', align: 'right', render: (v: number) => (v ? `₹${v}` : '—') },
                { title: 'RAG', dataIndex: 'rag', render: ragTag },
              ] as any} />
          </Card>
        </>
      )}
    </div>
  );
}

export function BudgetAnalytics() {
  const [planId, setPlanId] = useState<string>();
  const q = useQuery({ queryKey: ['budget-an', planId], enabled: !!planId, queryFn: async () => (await api.get('/budget/analytics', { params: { planId } })).data });
  const d = q.data;
  const unitCols = [
    { title: 'Zone', dataIndex: 'zone' }, { title: 'Site', dataIndex: 'site' }, { title: 'Route', dataIndex: 'route', ellipsis: true }, { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
  ];
  return (
    <div>
      <PageTitle title="Budget Analytics" extra={<PlanPicker value={planId} onChange={setPlanId} />} />
      {!d ? <Card loading={q.isLoading}><Empty /></Card> : (
        <>
          <TileGrid tiles={[
            { key: 'l', label: 'Loss-making units', value: d.lossMaking.length, color: 'red' },
            { key: 'f', label: 'Fuel over budget', value: formatINRCompact(d.leakage.totals.fuel), color: 'orange' },
            { key: 'k', label: 'Unbilled KM (odometer > billing)', value: formatIndianNumber(d.leakage.totals.unbilledKm), color: 'gold' },
            { key: 'm', label: 'Maintenance over budget', value: formatINRCompact(d.leakage.totals.maintenance), color: 'magenta' },
          ]} />
          <Row gutter={[12, 12]}>
            <Col span={24}>
              <Card size="small" title="Zone rollup (to date)">
                <Table size="small" rowKey="zone" pagination={false} dataSource={d.zones} columns={[
                  { title: 'Zone', dataIndex: 'zone' }, { title: 'Units', dataIndex: 'units', align: 'right' }, { title: 'Revenue', dataIndex: 'revenue', align: 'right', render: money },
                  { title: 'Cost', dataIndex: 'cost', align: 'right', render: money }, { title: 'Profit', dataIndex: 'profit', align: 'right', render: (v: number) => <b style={{ color: v < 0 ? '#cf1322' : '#389e0d' }}>{money(v)}</b> },
                  { title: 'Budget profit', dataIndex: 'budgetProfit', align: 'right', render: money }, { title: 'Margin', dataIndex: 'marginPct', align: 'right', render: (v: number) => (v === null ? '—' : `${v}%`) },
                  { title: 'Loss units', dataIndex: 'lossUnits', align: 'right' }, { title: 'Fuel leakage', dataIndex: 'fuelLeakage', align: 'right', render: money },
                ] as any} />
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card size="small" title="Loss-making units">
                <Table size="small" rowKey="id" pagination={{ pageSize: 8, size: 'small' }} dataSource={d.lossMaking} locale={{ emptyText: 'No loss-making units 🎉' }} columns={[...unitCols, { title: 'Actual profit', dataIndex: 'actualProfit', align: 'right', render: (v: number) => <span style={{ color: '#cf1322' }}>{money(v)}</span> }] as any} />
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card size="small" title="Fuel leakage (actual fuel above budget)">
                <Table size="small" rowKey="id" pagination={false} dataSource={d.leakage.fuel} columns={[...unitCols, { title: 'Over budget', dataIndex: 'fuelLeakage', align: 'right', render: money }] as any} />
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card size="small" title="KM leakage">
                <Table size="small" rowKey="id" pagination={false} dataSource={d.leakage.km} columns={[...unitCols, { title: 'Unbilled KM', dataIndex: 'unbilledKm', align: 'right' }, { title: 'Billing KM shortfall', dataIndex: 'kmShortfall', align: 'right' }] as any} />
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card size="small" title="Maintenance above budget">
                <Table size="small" rowKey="id" pagination={false} dataSource={d.leakage.maintenance} columns={[...unitCols, { title: 'Over budget', dataIndex: 'maintenanceOver', align: 'right', render: money }] as any} />
              </Card>
            </Col>
          </Row>
        </>
      )}
    </div>
  );
}

// ───────────── Zone analytics ─────────────

export function ZoneAnalytics() {
  const navigate = useNavigate();
  const [range, setRange] = useState<[string, string]>([dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')]);
  const [scope, setScope] = useState<{ level?: string; id?: string; title?: string }>({});
  const params = { from: range[0], to: range[1], [`${scope.level}Id`]: scope.id };
  const q = useQuery({ queryKey: ['zone-an', params], queryFn: async () => (await api.get('/zones/analytics', { params: scope.level ? params : { from: range[0], to: range[1] } })).data });
  const d = q.data;
  const drillCols = (k: string, label: string) => [
    { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> }, { title: 'Site', dataIndex: 'site' },
    { title: label, dataIndex: k, align: 'right' as const, render: money }, { title: 'KM', dataIndex: 'km', align: 'right' as const, render: (v: number) => formatIndianNumber(v) },
    { title: '₹ / KM', key: 'pk', align: 'right' as const, render: (_: any, r: any) => (r.km ? `₹${Math.round((r[k] / r.km) * 100) / 100}` : '—') },
  ];
  const chart = useMemo(() => (d?.zones ?? []).map((z: any) => ({ name: z.zone, Income: z.income, Expenses: z.expenses, Budget: z.budget, 'Net profit': z.netProfit, 'Margin %': z.profitPct ?? 0 })), [d]);
  return (
    <div>
      <PageTitle title="Zone Analytics" extra={
        <Space wrap>
          <DatePicker.RangePicker format={DATE_FMT} allowClear={false} value={[dayjs(range[0]), dayjs(range[1])]} onChange={(r) => r?.[0] && r[1] && setRange([r[0].format('YYYY-MM-DD'), r[1].format('YYYY-MM-DD')])} />
          <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/branches/new')}>Branch</Button>
          <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/zones/new')}>Zone</Button>
          <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/sites/new')}>Site</Button>
          <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/routes/new')}>Route</Button>
        </Space>
      } />
      <Row gutter={12}>
        <Col xs={24} lg={6}>
          <Card size="small" title="Branch → Zone → Site → Route" extra={scope.level && <a onClick={() => setScope({})}>Clear</a>}>
            {d?.tree && <Tree showLine defaultExpandAll treeData={d.tree} selectedKeys={scope.id ? [`${scope.level?.[0]}:${scope.id}`] : []}
              onSelect={(_, info: any) => { const n = info.node; const [p, id] = String(n.key).split(':'); setScope(info.selected ? { level: { b: 'branch', z: 'zone', s: 'site', r: 'route' }[p], id, title: n.title } : {}); }} />}
          </Card>
        </Col>
        <Col xs={24} lg={18}>
          {scope.title && <Alert style={{ marginBottom: 12 }} type="info" showIcon message={`Scope: ${scope.level} · ${scope.title}`} />}
          <TileGrid loading={q.isLoading} tiles={[
            { key: 'i', label: 'Income', value: formatINRCompact(d?.totals.income ?? 0), color: 'green' },
            { key: 'e', label: 'Expenses', value: formatINRCompact(d?.totals.expenses ?? 0), color: 'orange' },
            { key: 'b', label: 'Budget (cost)', value: formatINRCompact(d?.totals.budget ?? 0), sub: d?.totals.budget ? `${Math.round((d.totals.expenses / d.totals.budget) * 1000) / 10}% used` : 'no budget plan', color: 'blue' },
            { key: 'p', label: 'Net profit', value: formatINRCompact(d?.totals.netProfit ?? 0), sub: d?.totals.income ? `${Math.round((d.totals.netProfit / d.totals.income) * 1000) / 10}% margin` : '', color: (d?.totals.netProfit ?? 0) < 0 ? 'red' : 'purple' },
          ]} />
          <Row gutter={[12, 12]}>
            <Col xs={24} xl={12}><Card size="small" title="Income vs Expense"><ResponsiveContainer width="100%" height={220}><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis tickFormatter={(v) => formatINRCompact(v)} /><RTooltip formatter={(v: number) => formatINR(v)} /><Legend /><Bar dataKey="Income" fill="#52c41a" /><Bar dataKey="Expenses" fill="#fa8c16" /></BarChart></ResponsiveContainer></Card></Col>
            <Col xs={24} xl={12}><Card size="small" title="Budget vs Expense"><ResponsiveContainer width="100%" height={220}><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis tickFormatter={(v) => formatINRCompact(v)} /><RTooltip formatter={(v: number) => formatINR(v)} /><Legend /><Bar dataKey="Budget" fill="#91caff" /><Bar dataKey="Expenses" fill="#fa8c16" /></BarChart></ResponsiveContainer></Card></Col>
            <Col xs={24} xl={12}><Card size="small" title="Net Profit"><ResponsiveContainer width="100%" height={200}><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis tickFormatter={(v) => formatINRCompact(v)} /><RTooltip formatter={(v: number) => formatINR(v)} /><Bar dataKey="Net profit" fill="#722ed1" /></BarChart></ResponsiveContainer></Card></Col>
            <Col xs={24} xl={12}><Card size="small" title="Margin %"><ResponsiveContainer width="100%" height={200}><LineChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis unit="%" /><RTooltip /><Line dataKey="Margin %" stroke="#13c2c2" strokeWidth={2} /></LineChart></ResponsiveContainer></Card></Col>
            <Col span={24}>
              <Card size="small" title="Zones">
                <Table size="small" rowKey="zoneId" pagination={false} dataSource={d?.zones} scroll={{ x: 'max-content' }} columns={[
                  { title: 'Zone', dataIndex: 'zone' }, { title: 'Branch', dataIndex: 'branch' }, { title: 'Sites', dataIndex: 'sites', align: 'right' }, { title: 'Routes', dataIndex: 'routes', align: 'right' },
                  { title: 'Vehicles', dataIndex: 'vehicles', align: 'right' }, { title: 'Drivers', dataIndex: 'drivers', align: 'right' }, { title: 'Budget', dataIndex: 'budget', align: 'right', render: money },
                  { title: 'Income', dataIndex: 'income', align: 'right', render: money }, { title: 'Expenses', dataIndex: 'expenses', align: 'right', render: money },
                  { title: 'Budget util %', dataIndex: 'budgetUtilPct', align: 'right', render: (v: number) => (v === null ? '—' : <span style={{ color: v > 100 ? '#cf1322' : undefined }}>{v}%</span>) },
                  { title: 'Net profit', dataIndex: 'netProfit', align: 'right', render: (v: number) => <b style={{ color: v < 0 ? '#cf1322' : '#389e0d' }}>{money(v)}</b> },
                  { title: 'Profit %', dataIndex: 'profitPct', align: 'right', render: (v: number) => (v === null ? '—' : `${v}%`) },
                ] as any} />
              </Card>
            </Col>
            <Col span={24}>
              <Card size="small">
                <Tabs items={[
                  { key: 'f', label: 'Fuel', children: <Table size="small" rowKey="vehicleId" pagination={false} dataSource={[...(d?.drill ?? [])].sort((a: any, b: any) => b.fuel - a.fuel)} columns={drillCols('fuel', 'Fuel cost')} /> },
                  { key: 't', label: 'Tyre', children: <Table size="small" rowKey="vehicleId" pagination={false} dataSource={[...(d?.drill ?? [])].sort((a: any, b: any) => b.tyre - a.tyre)} columns={drillCols('tyre', 'Tyre cost')} /> },
                  { key: 'm', label: 'Maintenance', children: <Table size="small" rowKey="vehicleId" pagination={false} dataSource={[...(d?.drill ?? [])].sort((a: any, b: any) => b.maintenance - a.maintenance)} columns={drillCols('maintenance', 'Maintenance')} /> },
                  { key: 'o', label: 'Other expenses', children: <Table size="small" rowKey="vehicleId" pagination={false} dataSource={[...(d?.drill ?? [])].sort((a: any, b: any) => b.other - a.other)} columns={drillCols('other', 'Other')} /> },
                  { key: 'tr', label: 'Trip details', children: <Table size="small" rowKey="vehicleId" pagination={false} dataSource={d?.drill} columns={[{ title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> }, { title: 'Site', dataIndex: 'site' }, { title: 'Trips', dataIndex: 'trips', align: 'right' }, { title: 'Billing KM', dataIndex: 'km', align: 'right' }, { title: 'Odometer KM', dataIndex: 'odoKm', align: 'right' }, { title: 'Income', dataIndex: 'revenue', align: 'right', render: money }, { title: 'Profit', dataIndex: 'profit', align: 'right', render: (v: number) => <span style={{ color: v < 0 ? '#cf1322' : '#389e0d' }}>{money(v)}</span> }] as any} /> },
                ]} />
              </Card>
            </Col>
          </Row>
        </Col>
      </Row>
    </div>
  );
}
