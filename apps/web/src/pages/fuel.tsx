import { FileAddOutlined, UploadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, DatePicker, Progress, Row, Select, Space, Table, Tabs, Tag, Typography, Upload } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDateTime, formatINR, formatINRCompact, formatIndianNumber, type StatusCode } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DateRangeQuick, quickRange, type DateRange } from '../components/DateRangeQuick';
import { VehicleNo } from '../components/display';
import { RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { MonthlyGrid } from '../components/MonthlyGrid';
import { PageTitle } from '../layout/AppShell';

const L = (v: number) => `${formatIndianNumber(v, 1)} L`;

// ───────────── Dashboard ─────────────

export function FuelDashboard() {
  const [range, setRange] = useState<DateRange>(quickRange('month'));
  const [siteId, setSiteId] = useState<string>();
  const q = useQuery({ queryKey: ['fuel-dash', range.from, range.to, siteId], queryFn: async () => (await api.get('/fuel/dashboard', { params: { from: range.from, to: range.to, siteId } })).data });
  const d = q.data;
  const t = (k: string) => d?.byType?.[k] ?? { qty: 0, cost: 0 };
  return (
    <div>
      <PageTitle title="Fuel Dashboard" extra={<Space wrap><DateRangeQuick value={range} onChange={setRange} /><RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 190 }} /></Space>} />
      {!d ? (
        <Card loading />
      ) : (
        <>
          <TileGrid
            min={190}
            tiles={[
              { key: 'qty', label: 'Total Fuel Consumed', value: L(d.totals.qty), sub: `${d.totals.fills} fill-ups`, color: 'orange' },
              { key: 'cost', label: 'Total Fuel Cost', value: formatINRCompact(d.totals.cost), sub: `avg ${formatINR(d.totals.avgRate, 2)}/L`, color: 'red' },
              { key: 'mil', label: 'Avg Fleet Mileage', value: `${d.totals.mileage} km/L`, sub: `${formatIndianNumber(d.totals.totalKm)} km travelled`, color: 'green' },
              ...['DIESEL', 'PETROL', 'CNG', 'ELECTRIC'].map((k, i) => ({ key: k, label: k[0] + k.slice(1).toLowerCase(), value: L(t(k).qty), sub: formatINR(t(k).cost), color: ['gold', 'magenta', 'cyan', 'blue'][i] })),
              ...d.bowsers.map((b: any) => ({ key: b.id, label: `Bowser Stock · ${b.name}`, value: L(b.balance), sub: `used ${L(b.usedInPeriod)} in period`, color: 'purple' })),
            ]}
          />
          <Row gutter={[12, 12]}>
            <Col xs={24} xl={12}>
              <Card size="small" title="Fuel provider analysis">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={d.providers}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="provider" />
                    <YAxis yAxisId="l" />
                    <YAxis yAxisId="r" orientation="right" tickFormatter={(v) => formatINRCompact(v)} />
                    <RTooltip formatter={(v: number, n: string) => (n === 'Cost' ? formatINR(v) : L(v))} />
                    <Legend />
                    <Bar yAxisId="l" dataKey="qty" name="Litres" fill="#fa8c16" />
                    <Bar yAxisId="r" dataKey="cost" name="Cost" fill="#1677ff" />
                  </BarChart>
                </ResponsiveContainer>
                <Table
                  size="small"
                  rowKey="provider"
                  pagination={false}
                  dataSource={d.providers}
                  columns={[
                    { title: 'Provider', dataIndex: 'provider' },
                    { title: 'Qty', dataIndex: 'qty', align: 'right', render: L },
                    { title: 'Cost', dataIndex: 'cost', align: 'right', render: (v: number) => formatINR(v) },
                    { title: 'Manual', dataIndex: 'manual', align: 'right' },
                    { title: 'Auto', dataIndex: 'auto', align: 'right' },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card size="small" title="Bowser stock">
                {d.bowsers.length === 0 && <Typography.Text type="secondary">No bowsers</Typography.Text>}
                {d.bowsers.map((b: any) => (
                  <div key={b.id} style={{ marginBottom: 12 }}>
                    <Space>
                      <b>{b.name}</b>
                      <VehicleNo value={b.vehicle} />
                      <Tag>{b.fuelType}</Tag>
                    </Space>
                    <Progress percent={Math.round((b.balance / b.capacity) * 100)} format={() => `${L(b.balance)} / ${L(b.capacity)}`} status={b.balance / b.capacity < 0.2 ? 'exception' : 'normal'} />
                  </div>
                ))}
              </Card>
            </Col>
            <Col span={24}>
              <Card size="small" title="Recent fill-ups">
                <Table
                  size="small"
                  rowKey="id"
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                  dataSource={d.recent}
                  columns={[
                    { title: 'Date', dataIndex: 'entryDate', render: formatDateTime },
                    { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                    { title: 'Driver', dataIndex: 'driver' },
                    { title: 'Fuel', dataIndex: 'fuelType' },
                    { title: 'Qty', dataIndex: 'qty', align: 'right', render: L },
                    { title: 'Rate', dataIndex: 'rate', align: 'right', render: (v: number) => formatINR(v, 2) },
                    { title: 'Cost', dataIndex: 'cost', align: 'right', render: (v: number) => formatINR(v, 2) },
                    { title: 'Odo', dataIndex: 'odometer', align: 'right', render: (v: number) => (v ? formatIndianNumber(v) : '—') },
                    { title: 'Mileage', dataIndex: 'mileage', align: 'right', render: (v: number) => (v ? `${v} km/L` : '—') },
                    { title: 'Provider', dataIndex: 'provider' },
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

// ───────────── Mileage report & fuel calendar (same monthly data) ─────────────

const FUEL_CAL: StatusCode[] = [
  { code: 'TRIPS_FUEL', label: 'Trips and Fuel', short: 'TF', color: '#95de64', positive: true },
  { code: 'TRIPS', label: 'Trips', short: 'T', color: '#bae0ff', positive: true },
  { code: 'FUEL', label: 'Fuel', short: 'F', color: '#ffd591' },
];

function useMonthly(path: string) {
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [siteId, setSiteId] = useState<string>();
  const q = useQuery({ queryKey: [path, month, siteId], queryFn: async () => (await api.get(path, { params: { month, siteId } })).data });
  const toolbar = (
    <>
      <DatePicker picker="month" value={dayjs(month + '-01')} onChange={(d) => d && setMonth(d.format('YYYY-MM'))} format="MMM YYYY" allowClear={false} />
      <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 200 }} />
    </>
  );
  return { q, month, toolbar };
}

export function MileageReport() {
  const { q, month, toolbar } = useMonthly('/fuel/monthly');
  const tot = q.data?.totals;
  const mil = (v: number | null, target: number | null) =>
    v === null ? '—' : <span style={{ color: target && v < target * 0.9 ? '#cf1322' : target && v >= target ? '#389e0d' : undefined }}>{v}</span>;
  return (
    <div>
      <PageTitle title="Mileage Report" />
      <TileGrid
        loading={q.isLoading}
        tiles={[
          { key: 'km', label: 'Total Distance', value: `${formatIndianNumber(tot?.km ?? 0)} km`, color: 'blue' },
          { key: 'q', label: 'Fuel Consumed', value: L(tot?.fuelQty ?? 0), color: 'orange' },
          { key: 'c', label: 'Fuel Cost', value: formatINRCompact(tot?.fuelCost ?? 0), color: 'red' },
          { key: 't', label: 'Trip Count', value: formatIndianNumber(tot?.trips ?? 0), color: 'green' },
          { key: 'm', label: 'Overall Mileage', value: tot?.fuelQty ? `${Math.round((tot.km / tot.fuelQty) * 100) / 100} km/L` : '—', color: 'purple' },
        ]}
      />
      <MonthlyGrid
        days={q.data?.days ?? []}
        rows={q.data?.rows ?? []}
        codes={FUEL_CAL}
        loading={q.isFetching}
        rowHeader="Vehicle"
        exportName={`mileage-${month}`}
        cellText={(r, d) => (r.cells[d]?.km ? r.cells[d].km : r.cells[d]?.fills ? '⛽' : '')}
        cellTip={(r, d) => {
          const c = r.cells[d];
          return c ? `${c.km} km · ${c.trips} trip(s)${c.fills ? ` · fuel ${c.fuelQty} L (${formatINR(c.fuelCost)})` : ''}` : 'No activity';
        }}
        summary={[
          { key: 'tm', label: 'Target km/L', value: (r: any) => r.summary.targetMileage ?? '—', raw: (r: any) => r.summary.targetMileage ?? '' },
          { key: 'am', label: 'Avg Mileage', value: (r: any) => mil(r.summary.avgMileage, r.summary.targetMileage), raw: (r: any) => r.summary.avgMileage ?? '' },
          { key: 'om', label: 'Overall Mileage', value: (r: any) => mil(r.summary.overallMileage, r.summary.targetMileage), raw: (r: any) => r.summary.overallMileage ?? '' },
          { key: 'fq', label: 'Fuel Qty (L)', value: (r: any) => formatIndianNumber(r.summary.fuelQty, 1), raw: (r: any) => r.summary.fuelQty },
          { key: 'fc', label: 'Total Cost', value: (r: any) => formatINR(r.summary.fuelCost), raw: (r: any) => r.summary.fuelCost },
          { key: 'km', label: 'Total KM', value: (r: any) => formatIndianNumber(r.summary.km), raw: (r: any) => r.summary.km },
          { key: 'tr', label: 'Trips', value: (r: any) => r.summary.trips, raw: (r: any) => r.summary.trips },
        ]}
        toolbar={toolbar}
      />
    </div>
  );
}

export function FuelCalendar() {
  const { q, month, toolbar } = useMonthly('/fuel/calendar');
  return (
    <div>
      <PageTitle title="Fuel Calendar" />
      <MonthlyGrid
        days={q.data?.days ?? []}
        rows={q.data?.rows ?? []}
        codes={FUEL_CAL}
        loading={q.isFetching}
        rowHeader="Vehicle"
        exportName={`fuel-calendar-${month}`}
        cellTip={(r, d) => {
          const c = r.cells[d];
          return c ? `${c.trips} trip(s), ${c.km} km${c.fills ? ` · ${c.fills} fill(s), ${c.fuelQty} L` : ''}` : 'No Activity';
        }}
        summary={[
          { key: 'fc', label: 'Fuel Count', value: (r: any) => r.summary.fills, raw: (r: any) => r.summary.fills },
          { key: 'fq', label: 'Fuel Qty (L)', value: (r: any) => formatIndianNumber(r.summary.fuelQty, 1), raw: (r: any) => r.summary.fuelQty },
          { key: 'km', label: 'Travelled KM', value: (r: any) => formatIndianNumber(r.summary.km), raw: (r: any) => r.summary.km },
          { key: 'tc', label: 'Trip Count', value: (r: any) => r.summary.trips, raw: (r: any) => r.summary.trips },
        ]}
        toolbar={toolbar}
      />
    </div>
  );
}

// ───────────── Entry lists ─────────────

const payTag = (s: string) => <Tag color={s === 'PAID' ? 'success' : s === 'PARTIAL' ? 'warning' : 'error'}>{s === 'UNPAID' ? 'Not Paid' : s[0] + s.slice(1).toLowerCase()}</Tag>;

export const FuelEntriesList = () => (
  <ListPage resource="fuel-entries" basePath="/fuel/entries" attachmentEntity="FuelEntry" docTypes={['Bill', 'Odometer photo']} render={{ paymentStatus: (r) => payTag(r.paymentStatus), mileage: (r) => (r.mileage ? `${r.mileage}` : '—') }} />
);
export const FuelEntryForm = () => <FormWizard resource="fuel-entries" basePath="/fuel/entries" attachmentEntity="FuelEntry" docTypes={['Bill', 'Odometer photo']} />;

function BowserStock() {
  const q = useQuery({ queryKey: ['bowser-stock'], queryFn: async () => (await api.get('/fuel/bowser-stock')).data as any[] });
  return (
    <TileGrid
      loading={q.isLoading}
      min={220}
      tiles={(q.data ?? []).map((b) => ({ key: b.id, label: `${b.name} · ${b.fuelType}`, value: `${formatIndianNumber(b.balance, 1)} L`, sub: `balance of ${formatIndianNumber(b.capacity)} L capacity`, color: b.balance / b.capacity < 0.2 ? 'red' : 'purple' }))}
    />
  );
}

export function BowserEntriesPage() {
  return (
    <Tabs
      items={[
        { key: 'e', label: 'Stock entries', children: <ListPage resource="bowser-entries" basePath="/fuel/bowser" toolbar={<BowserStock />} render={{ paymentStatus: (r) => payTag(r.paymentStatus) }} /> },
        { key: 'b', label: 'Bowsers', children: <ListPage resource="bowsers" basePath="/fuel/bowsers" title="Bowsers" /> },
      ]}
    />
  );
}
export const BowserEntryForm = () => <FormWizard resource="bowser-entries" basePath="/fuel/bowser" />;
export const BowserForm = () => <FormWizard resource="bowsers" basePath="/fuel/bowser" />;

export const FuelStationsList = () => <ListPage resource="fuel-stations" basePath="/fuel/stations" />;
export const FuelStationForm = () => <FormWizard resource="fuel-stations" basePath="/fuel/stations" />;

export function FuelCardPage() {
  const { message } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const [provider, setProvider] = useState('BPCL');
  const [busy, setBusy] = useState(false);
  const toolbar = (
    <Card size="small" style={{ marginBottom: 12 }}>
      <Space wrap>
        <Typography.Text strong>Import statement</Typography.Text>
        <Select value={provider} onChange={setProvider} options={['BPCL', 'Indian Oil', 'HPCL'].map((x) => ({ value: x, label: x }))} style={{ width: 120 }} />
        <Upload
          accept=".csv"
          showUploadList={false}
          beforeUpload={async (file) => {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('provider', provider);
            setBusy(true);
            try {
              const { data } = await api.post('/fuel/card/import', fd);
              message.success(`${data.created} new, ${data.updated} updated${data.errors.length ? `, ${data.errors.length} row(s) skipped` : ''}`);
              if (data.errors.length) message.warning(data.errors.slice(0, 3).map((e: any) => `Row ${e.row}: ${e.error}`).join(' · '));
              inv('fuel-card');
            } catch (e) {
              message.error(errMsg(e));
            } finally {
              setBusy(false);
            }
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} loading={busy} disabled={!can('fuel-card', 'add')}>
            Upload CSV
          </Button>
        </Upload>
        {can('fuel-entries', 'add') && (
          <Button
            icon={<FileAddOutlined />}
            onClick={async () => {
              try {
                const { data } = await api.post('/fuel/card/create-entries');
                message.success(`${data.created} fuel entries created${data.unmatchedVehicles ? ` · ${data.unmatchedVehicles} transaction(s) have no matching vehicle` : ''}`);
                inv('fuel-card');
                inv('fuel-entries');
              } catch (e) {
                message.error(errMsg(e));
              }
            }}
          >
            Create fuel entries from card
          </Button>
        )}
      </Space>
      <Alert
        style={{ marginTop: 8 }}
        type="info"
        showIcon
        message="CSV columns: Transaction Date, Product, Quantity, Rate, Amount, Vehicle Number, Station, Location, Wallet, Wallet Balance, Transaction ID. Re-uploading the same statement updates rows instead of duplicating them. A direct BPCL API connection can replace this later."
      />
    </Card>
  );
  return <ListPage resource="fuel-card" basePath="/fuel/card" toolbar={toolbar} hideAdd />;
}

// ───────────── AdBlue ─────────────

export function AdBlueStock() {
  const q = useQuery({ queryKey: ['adblue-stock'], queryFn: async () => (await api.get('/adblue/stock')).data });
  const d = q.data;
  return (
    <>
      <TileGrid
        loading={q.isLoading}
        tiles={[
          { key: 't', label: 'Total Purchased', value: L(d?.purchased ?? 0), color: 'blue' },
          { key: 'd', label: 'Distributed', value: L(d?.distributed ?? 0), color: 'cyan' },
          { key: 'r', label: 'Remaining (central)', value: L(d?.remaining ?? 0), color: (d?.remaining ?? 0) < 100 ? 'red' : 'green' },
          ...(d?.sites ?? []).map((s: any) => ({ key: s.siteId, label: `At ${s.site}`, value: L(s.balance), sub: `used ${L(s.used)} · returned ${L(s.returned)}`, color: 'purple' })),
        ]}
      />
    </>
  );
}

export const AdBluePurchaseList = () => <ListPage resource="adblue-purchase" basePath="/adblue/purchase" toolbar={<AdBlueStock />} />;
export const AdBluePurchaseForm = () => <FormWizard resource="adblue-purchase" basePath="/adblue/purchase" />;
export const AdBlueDistributionList = () => <ListPage resource="adblue-distribution" basePath="/adblue/distribution" toolbar={<AdBlueStock />} />;
export const AdBlueDistributionForm = () => <FormWizard resource="adblue-distribution" basePath="/adblue/distribution" />;
export const AdBlueEntryList = () => <ListPage resource="adblue-entry" basePath="/adblue/entry" />;
export const AdBlueEntryForm = () => <FormWizard resource="adblue-entry" basePath="/adblue/entry" />;
export const AdBlueReturnList = () => <ListPage resource="adblue-return" basePath="/adblue/return" toolbar={<AdBlueStock />} />;
export const AdBlueReturnForm = () => <FormWizard resource="adblue-return" basePath="/adblue/return" />;
