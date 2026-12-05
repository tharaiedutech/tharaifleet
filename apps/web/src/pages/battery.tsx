import { useQuery } from '@tanstack/react-query';
import { Card, Col, Row, Table, Tag } from 'antd';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatINR, formatINRCompact } from '@tharai/shared';
import { api } from '../api/client';
import { VehicleNo } from '../components/display';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

const W_COLOR: Record<string, string> = { 'In warranty': 'success', Expiring: 'warning', Expired: 'error' };
const S_COLOR: Record<string, string> = { INSTALLED: 'green', IN_STOCK: 'cyan', UNDER_SERVICE: 'orange', REPLACED: 'default', SCRAPPED: 'red' };
const AGE = ['#52c41a', '#1677ff', '#faad14', '#f5222d'];

export function BatteryDashboard() {
  const q = useQuery({ queryKey: ['battery-dash'], queryFn: async () => (await api.get('/battery/dashboard')).data });
  const d = q.data;
  return (
    <div>
      <PageTitle title="Battery Dashboard" />
      <TileGrid
        loading={q.isLoading}
        tiles={[
          { key: 't', label: 'Active batteries', value: d?.overview.total ?? 0, color: 'blue' },
          { key: 'i', label: 'Installed', value: d?.overview.installed ?? 0, color: 'green' },
          { key: 's', label: 'In Stock', value: d?.overview.inStock ?? 0, color: 'cyan' },
          { key: 'w', label: 'Warranty expiring', value: d?.warranty.expiring ?? 0, sub: `${d?.warranty.expired ?? 0} expired`, color: 'orange' },
          { key: 'sv', label: 'Service overdue', value: d?.service.overdue ?? 0, sub: `${d?.service.dueIn7 ?? 0} due in 7 days`, color: 'red' },
          { key: 'c', label: 'Total spend', value: formatINRCompact(d?.financials.totalCost ?? 0), sub: `${formatINRCompact(d?.financials.unpaid ?? 0)} unpaid`, color: 'purple' },
        ]}
      />
      {d && (
        <Row gutter={[12, 12]}>
          <Col xs={24} md={12} xl={8}>
            <Card size="small" title="Health — battery age">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart><Pie data={d.health} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80}>{d.health.map((_: any, i: number) => <Cell key={i} fill={AGE[i]} />)}</Pie><RTooltip /><Legend /></PieChart>
              </ResponsiveContainer>
            </Card>
          </Col>
          <Col xs={24} md={12} xl={16}>
            <Card size="small" title="Daily activity (30 days)">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={d.daily.map((x: any) => ({ ...x, day: formatDate(x.date).slice(0, 5) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" /><YAxis allowDecimals={false} /><RTooltip /><Legend />
                  <Bar dataKey="services" name="Services" stackId="a" fill="#1677ff" /><Bar dataKey="replacements" name="Replacements" stackId="a" fill="#fa8c16" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </Col>
          <Col xs={24} xl={16}>
            <Card size="small" title="Recent purchases">
              <Table size="small" rowKey="id" pagination={false} dataSource={d.recent} columns={[
                { title: 'Serial', dataIndex: 'serialNo' }, { title: 'Brand', dataIndex: 'brand' }, { title: 'Model', dataIndex: 'model' },
                { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => (v ? <VehicleNo value={v} /> : 'Stock') },
                { title: 'Purchased', dataIndex: 'purchaseDate', render: formatDate }, { title: 'Total', dataIndex: 'total', align: 'right', render: (v: number) => formatINR(v) },
                { title: 'Status', dataIndex: 'status', render: (s: string) => <Tag color={S_COLOR[s]}>{s.replace('_', ' ').toLowerCase()}</Tag> },
              ]} />
            </Card>
          </Col>
          <Col xs={24} xl={8}>
            <Card size="small" title="Top brands">
              <Table size="small" rowKey="brand" pagination={false} dataSource={d.brands} columns={[{ title: 'Brand', dataIndex: 'brand' }, { title: 'Count', dataIndex: 'count', align: 'right' }, { title: 'Spend', dataIndex: 'cost', align: 'right', render: (v: number) => formatINRCompact(v) }]} />
            </Card>
          </Col>
        </Row>
      )}
    </div>
  );
}

export const BatteriesList = ({ inactive }: { inactive?: boolean }) => (
  <ListPage resource="batteries" basePath="/battery" inactive={inactive} attachmentEntity="Battery" docTypes={['Invoice', 'Warranty card']}
    render={{ warrantyStatus: (r) => <Tag color={W_COLOR[r.warrantyStatus]}>{r.warrantyStatus}</Tag>, status: (r) => <Tag color={S_COLOR[r.status]}>{r.status.replace('_', ' ').toLowerCase()}</Tag> }} />
);
export const BatteryForm = () => <FormWizard resource="batteries" basePath="/battery" attachmentEntity="Battery" docTypes={['Invoice', 'Warranty card']} />;
export const BatteryServicesList = () => <ListPage resource="battery-services" basePath="/battery/service" />;
export const BatteryServiceForm = () => <FormWizard resource="battery-services" basePath="/battery/service" />;
