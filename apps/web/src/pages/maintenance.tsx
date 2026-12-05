import { CheckCircleOutlined, FileAddOutlined, PlayCircleOutlined, SolutionOutlined, ToolOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, Card, Col, Form, Input, InputNumber, List, Modal, Row, Select, Space, Statistic, Table, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDate, formatDateTime, formatINR, formatIndianNumber } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { VehicleNo } from '../components/display';
import { DateInput, MasterSelect, RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

const PM_COLOR: Record<string, string> = { OK: 'success', DUE_SOON: 'warning', OVERDUE: 'error' };
const JOB_COLOR: Record<string, string> = { OPEN: 'orange', IN_PROGRESS: 'processing', COMPLETED: 'success', CLOSED: 'default' };
const SEV_COLOR: Record<string, string> = { LOW: 'default', MEDIUM: 'gold', HIGH: 'orange', CRITICAL: 'red' };
const payTag = (s: string) => <Tag color={s === 'PAID' ? 'success' : s === 'PARTIAL' ? 'warning' : 'error'}>{s === 'UNPAID' ? 'Not Paid' : s[0] + s.slice(1).toLowerCase()}</Tag>;

function Kpi({ title, k, money = true }: { title: string; k: any; money?: boolean }) {
  const up = (k?.delta ?? 0) > 0;
  return (
    <Card size="small">
      <Statistic title={title} value={money ? formatINR(k?.value ?? 0) : k?.value} />
      {k?.prev !== undefined && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          last month {formatINR(k.prev)}
          {k.delta !== null && <span style={{ color: up ? '#cf1322' : '#389e0d', marginLeft: 6 }}>{up ? '▲' : '▼'} {Math.abs(k.delta)}%</span>}
        </Typography.Text>
      )}
    </Card>
  );
}

export function MaintenanceDashboard() {
  const [vehicleType, setType] = useState<string>();
  const [kind, setKind] = useState<string>();
  const q = useQuery({ queryKey: ['maint-dash', vehicleType, kind], queryFn: async () => (await api.get('/maintenance/dashboard', { params: { vehicleType, kind } })).data });
  const d = q.data;
  return (
    <div>
      <PageTitle title="Maintenance Dashboard" extra={
        <Space wrap>
          <MasterSelect group="VEHICLE_TYPE" value={vehicleType} onChange={setType} placeholder="All vehicle groups" style={{ width: 170 }} />
          <Select allowClear placeholder="All maintenance types" value={kind} onChange={setKind} style={{ width: 190 }} options={[{ value: 'PREVENTIVE', label: 'Preventive' }, { value: 'CORRECTIVE', label: 'Corrective' }, { value: 'ACCIDENT', label: 'Accident' }]} />
        </Space>
      } />
      {!d ? <Card loading /> : (
        <Row gutter={[12, 12]}>
          <Col xs={12} lg={6}><Kpi title="Total cost (this month)" k={d.kpis.total} /></Col>
          <Col xs={12} lg={6}><Kpi title="Preventive" k={d.kpis.preventive} /></Col>
          <Col xs={12} lg={6}><Kpi title="Corrective" k={d.kpis.corrective} /></Col>
          <Col xs={12} lg={6}><Card size="small"><Statistic title="Downtime (90 days)" value={`${d.kpis.downtimePct}%`} /><Typography.Text type="secondary" style={{ fontSize: 12 }}>{d.kpis.downtimeHrs} hrs · {d.kpis.openIncidents} open incidents</Typography.Text></Card></Col>
          <Col xs={24} xl={14}>
            <Card size="small" title="Upcoming services (due soon / overdue)">
              <Table size="small" rowKey="id" pagination={{ pageSize: 8, size: 'small' }} dataSource={d.upcoming} columns={[
                { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                { title: 'Service', dataIndex: 'service' },
                { title: 'Due KM', dataIndex: 'nextDueKm', align: 'right', render: (v: number) => formatIndianNumber(v) },
                { title: 'KM to go', dataIndex: 'kmToGo', align: 'right', render: (v: number) => <span style={{ color: v < 0 ? '#cf1322' : undefined }}>{formatIndianNumber(v)}</span> },
                { title: 'Due date', dataIndex: 'nextDueDate', render: formatDate },
                { title: 'Status', dataIndex: 'status', render: (s: string) => <Tag color={PM_COLOR[s]}>{s.replace('_', ' ')}</Tag> },
              ]} />
            </Card>
          </Col>
          <Col xs={24} xl={10}>
            <Card size="small" title="Activity log">
              <List size="small" dataSource={d.activity} renderItem={(a: any) => (
                <List.Item extra={a.amount ? formatINR(a.amount) : null}>
                  <Space direction="vertical" size={0}><span>{a.text}</span><Typography.Text type="secondary" style={{ fontSize: 11 }}>{formatDateTime(a.at)}</Typography.Text></Space>
                </List.Item>
              )} />
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Breakdowns">
              <Table size="small" rowKey="id" pagination={false} dataSource={d.breakdowns} columns={[
                { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                { title: 'Issue', dataIndex: 'issue', ellipsis: true },
                { title: 'Reported', dataIndex: 'reportedOn', render: formatDate },
                { title: 'Severity', dataIndex: 'severity', render: (s: string) => <Tag color={SEV_COLOR[s]}>{s}</Tag> },
                { title: 'Down hrs', dataIndex: 'downtimeHrs', align: 'right' },
              ]} />
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Recurring issues (2+ incidents in 90 days)">
              <Table size="small" rowKey="vehicle" pagination={false} dataSource={d.recurring} locale={{ emptyText: 'None' }} columns={[
                { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                { title: 'Incidents', dataIndex: 'count', align: 'right' },
                { title: 'Issues', dataIndex: 'issues', render: (x: string[]) => x.join(' · ') },
              ]} />
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Parts replaced (90 days)">
              <Table size="small" rowKey="part" pagination={false} dataSource={d.parts} columns={[{ title: 'Part', dataIndex: 'part' }, { title: 'Qty', dataIndex: 'qty', align: 'right' }, { title: 'Cost', dataIndex: 'cost', align: 'right', render: (v: number) => formatINR(v) }]} />
            </Card>
          </Col>
          <Col xs={24} xl={12}>
            <Card size="small" title="Accidents">
              <Table size="small" rowKey="id" pagination={false} dataSource={d.accidents} locale={{ emptyText: 'No accidents' }} columns={[
                { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
                { title: 'What happened', dataIndex: 'issue' }, { title: 'Date', dataIndex: 'reportedOn', render: formatDate }, { title: 'Where', dataIndex: 'location' }, { title: 'Status', dataIndex: 'status' },
              ]} />
            </Card>
          </Col>
        </Row>
      )}
    </div>
  );
}

export const MaintenanceBillsList = () => <ListPage resource="maintenance-bills" basePath="/maintenance/bills" attachmentEntity="MaintenanceBill" docTypes={['Bill', 'Photo']} render={{ paymentStatus: (r) => payTag(r.paymentStatus) }} />;
export const MaintenanceBillForm = () => <FormWizard resource="maintenance-bills" basePath="/maintenance/bills" attachmentEntity="MaintenanceBill" docTypes={['Bill', 'Photo']} />;
export const VendorsList = () => <ListPage resource="vendors" basePath="/maintenance/vendors" />;
export const VendorForm = () => <FormWizard resource="vendors" basePath="/maintenance/vendors" />;

export function PmRulesList() {
  const { message } = App.useApp();
  const inv = useInvalidate();
  const navigate = useNavigate();
  const [svc, setSvc] = useState<any>();
  const [form] = Form.useForm();
  return (
    <>
      <ListPage
        resource="pm-rules"
        basePath="/maintenance/pm"
        render={{ status: (r) => <Tag color={PM_COLOR[r.status]}>{r.status.replace('_', ' ')}</Tag>, nextDueKm: (r) => <span>{formatIndianNumber(r.nextDueKm)}{r.kmToGo !== null ? <Typography.Text type={r.kmToGo < 0 ? 'danger' : 'secondary'} style={{ fontSize: 11 }}> ({r.kmToGo < 0 ? `${formatIndianNumber(-r.kmToGo)} over` : `${formatIndianNumber(r.kmToGo)} to go`})</Typography.Text> : null}</span> }}
        rowActions={[
          { key: 's', icon: <CheckCircleOutlined />, label: 'Mark serviced', onClick: (r) => { form.setFieldsValue({ date: dayjs().format('YYYY-MM-DD'), km: r.currentKm }); setSvc(r); } },
          { key: 'j', icon: <SolutionOutlined />, label: 'Create job card', onClick: async (r) => { try { const { data } = await api.post(`/maintenance/pm/${r.id}/job-card`); message.success(`Job card ${data.jobCardNo} created`); navigate(`/maintenance/jobcards/${data.id}/edit`); } catch (e) { message.error(errMsg(e)); } } },
        ]}
      />
      <Modal open={!!svc} onCancel={() => setSvc(undefined)} title={svc && `${svc.service} done`} onOk={async () => {
        const v = await form.validateFields();
        try { await api.post(`/maintenance/pm/${svc.id}/serviced`, v); message.success('Service recorded — next due recalculated'); setSvc(undefined); inv('pm-rules'); } catch (e) { message.error(errMsg(e)); }
      }}>
        <Form form={form} layout="vertical">
          <Form.Item name="date" label="Service date" rules={[{ required: true }]}><DateInput /></Form.Item>
          <Form.Item name="km" label="Odometer at service" rules={[{ required: true }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}
export const PmRuleForm = () => <FormWizard resource="pm-rules" basePath="/maintenance/pm" />;

export function IncidentsList() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  return (
    <ListPage
      resource="incidents"
      basePath="/maintenance/incidents"
      attachmentEntity="Incident"
      docTypes={['Photo', 'Police report', 'Other']}
      render={{ severity: (r) => <Tag color={SEV_COLOR[r.severity]}>{r.severity}</Tag>, status: (r) => <Tag color={r.status === 'RESOLVED' ? 'success' : r.status === 'JOB_CARD' ? 'processing' : 'error'}>{r.status.replace('_', ' ')}</Tag> }}
      rowActions={[{ key: 'j', icon: <SolutionOutlined />, label: 'Create job card', hidden: (r) => r.status === 'RESOLVED', onClick: async (r) => { try { const { data } = await api.post(`/maintenance/incidents/${r.id}/job-card`); message.success(`Job card ${data.jobCardNo} created`); navigate(`/maintenance/jobcards/${data.id}/edit`); } catch (e) { message.error(errMsg(e)); } } }]}
    />
  );
}
export const IncidentForm = () => <FormWizard resource="incidents" basePath="/maintenance/incidents" attachmentEntity="Incident" docTypes={['Photo', 'Police report', 'Other']} stayAfterCreate />;

export function JobCardsList() {
  const { message } = App.useApp();
  const inv = useInvalidate();
  const [billFor, setBillFor] = useState<any>();
  const [form] = Form.useForm();
  const move = async (r: any, status: string) => {
    try {
      await api.post(`/maintenance/jobcards/${r.id}/status`, { status });
      message.success(status === 'COMPLETED' && r.source === 'PM' ? 'Completed — PM rule updated' : status === 'COMPLETED' && r.source === 'BREAKDOWN' ? 'Completed — incident resolved' : `Moved to ${status.replace('_', ' ').toLowerCase()}`);
      inv('job-cards');
      inv('pm-rules');
      inv('incidents');
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  return (
    <>
      <ListPage
        resource="job-cards"
        basePath="/maintenance/jobcards"
        render={{ status: (r) => <Tag color={JOB_COLOR[r.status]}>{r.status.replace('_', ' ')}</Tag>, estimate: (r) => formatINR(r.estimate) }}
        rowActions={[
          { key: 'p', icon: <PlayCircleOutlined />, label: 'Start work', hidden: (r) => r.status !== 'OPEN', onClick: (r) => move(r, 'IN_PROGRESS') },
          { key: 'c', icon: <CheckCircleOutlined />, label: 'Mark completed', hidden: (r) => !['OPEN', 'IN_PROGRESS'].includes(r.status), onClick: (r) => move(r, 'COMPLETED') },
          { key: 'x', icon: <ToolOutlined />, label: 'Close', hidden: (r) => r.status !== 'COMPLETED', onClick: (r) => move(r, 'CLOSED') },
          { key: 'b', icon: <FileAddOutlined />, label: 'Raise maintenance bill', hidden: (r) => !['COMPLETED', 'CLOSED'].includes(r.status), onClick: (r) => { form.setFieldsValue({ paymentType: 'Credit', paidAmount: 0, billNo: '' }); setBillFor(r); } },
        ]}
      />
      <Modal open={!!billFor} onCancel={() => setBillFor(undefined)} title={billFor && `Bill for ${billFor.jobCardNo} (${formatINR(billFor.estimate)})`} onOk={async () => {
        const v = await form.validateFields();
        try { await api.post(`/maintenance/jobcards/${billFor.id}/bill`, v); message.success('Maintenance bill created'); setBillFor(undefined); inv('maintenance-bills'); } catch (e) { message.error(errMsg(e)); }
      }}>
        <Form form={form} layout="vertical">
          <Form.Item name="billNo" label="Bill No"><Input /></Form.Item>
          <Form.Item name="vendorId" label="Vendor (blank = job card's workshop)"><RefSelect resource="vendors" /></Form.Item>
          <Form.Item name="paymentType" label="Payment type"><Select options={['Credit', 'Cash', 'UPI', 'NEFT', 'Cheque'].map((x) => ({ value: x, label: x }))} /></Form.Item>
          <Form.Item name="paidAmount" label="Paid (₹)"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}
export const JobCardForm = () => <FormWizard resource="job-cards" basePath="/maintenance/jobcards" />;

export const WarrantiesList = () => <ListPage resource="warranties" basePath="/maintenance/warranty" attachmentEntity="Warranty" docTypes={['Warranty card', 'Claim document']} render={{ status: (r) => <Tag color={r.status === 'ACTIVE' ? 'success' : r.status === 'EXPIRED' ? 'error' : 'default'}>{r.status}</Tag> }} />;
export const WarrantyForm = () => <FormWizard resource="warranties" basePath="/maintenance/warranty" attachmentEntity="Warranty" docTypes={['Warranty card', 'Claim document']} />;
