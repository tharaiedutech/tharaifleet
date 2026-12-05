import { CalculatorOutlined, CheckOutlined, DatabaseOutlined, EditOutlined, EyeOutlined, FilePdfOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, App, Button, Card, Checkbox, Col, DatePicker, Descriptions, Divider, Drawer, Empty, InputNumber, Popover, Result, Row, Segmented, Select, Space, Statistic, Table, Tabs, Tag, Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatINR, formatINRCompact, PAYROLL_VARIABLES } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DATE_FMT } from '../components/display';
import { RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

type Cat = 'DRIVER' | 'EMPLOYEE' | 'SUPERVISOR';
const CATS = [{ value: 'DRIVER', label: 'Driver' }, { value: 'EMPLOYEE', label: 'Employee' }, { value: 'SUPERVISOR', label: 'Supervisor' }];
const CAT_COLOR: Record<string, string> = { EARNING: 'green', DEDUCTION: 'red', EMPLOYER_CONTRIBUTION: 'blue' };

// ───────────── Components & templates ─────────────

function VariablesHelp() {
  return (
    <Popover
      title="Formula variables"
      content={
        <div style={{ maxWidth: 420 }}>
          <Table size="small" pagination={false} rowKey="name" dataSource={PAYROLL_VARIABLES} columns={[{ title: 'Variable', dataIndex: 'name', render: (v: string) => <code>{v}</code> }, { title: 'Meaning', dataIndex: 'help' }]} />
          <Typography.Paragraph type="secondary" style={{ marginTop: 8, fontSize: 12 }}>
            Any earlier component's code (e.g. BASIC, DA) is also a variable. Operators: + − × ÷, comparisons, <code>cond ? a : b</code>, min, max, round, ceil, floor.
          </Typography.Paragraph>
        </div>
      }
    >
      <Button>Formula help</Button>
    </Popover>
  );
}

export function PayrollComponentsList() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const inv = useInvalidate();
  return (
    <ListPage
      resource="payroll-components"
      basePath="/payroll/components"
      render={{ category: (r) => <Tag color={CAT_COLOR[r.category]}>{r.category.replace('_', ' ').toLowerCase()}</Tag>, formula: (r) => (r.formula ? <code style={{ fontSize: 12 }}>{r.formula}</code> : '—') }}
      headerExtra={
        <>
          <VariablesHelp />
          {can('payroll.components', 'add') && (
            <Button
              icon={<DatabaseOutlined />}
              onClick={async () => {
                try {
                  const { data } = await api.post('/payroll/components/seed-defaults');
                  message.success(`${data.components} component(s) and ${data.templates} template(s) added`);
                  inv('payroll-components');
                  inv('payroll-templates');
                } catch (e) {
                  message.error(errMsg(e));
                }
              }}
            >
              Seed Defaults
            </Button>
          )}
        </>
      }
    />
  );
}
export const PayrollComponentForm = () => <FormWizard resource="payroll-components" basePath="/payroll/components" />;
export const PayrollTemplatesList = () => <ListPage resource="payroll-templates" basePath="/payroll/templates" />;
export const PayrollTemplateForm = () => <FormWizard resource="payroll-templates" basePath="/payroll/templates" />;

// ───────────── Run payroll ─────────────

function PayslipView({ data }: { data: any }) {
  const lines = (cat: string) => data.lines.filter((l: any) => l.category === cat);
  const cols = [
    { title: 'Component', dataIndex: 'name' },
    { title: 'Basis', dataIndex: 'basis', render: (v: string) => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v}</Typography.Text> },
    { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (v: number) => formatINR(v) },
  ];
  const a = data.attendance ?? { workingDays: data.workingDays, paidDays: data.presentDays, paidLeave: data.paidLeaveDays, halfDays: data.halfDays, trips: data.tripCount, km: data.totalKm };
  const totals = data.totals ?? { gross: data.grossEarnings, deductions: data.totalDeductions, employer: data.employerContrib, net: data.netPay };
  return (
    <div>
      <Descriptions size="small" bordered column={{ xs: 1, sm: 2, md: 3 }} items={[
        { key: 'n', label: 'Name', children: `${data.person?.name} (${data.person?.code})` },
        { key: 'p', label: 'Period', children: `${formatDate(data.period?.start ?? data.periodStart)} – ${formatDate(data.period?.end ?? data.periodEnd)}` },
        { key: 't', label: 'Template', children: data.template?.name },
        { key: 'w', label: 'Working / Paid days', children: `${a.workingDays} / ${a.paidDays}` },
        { key: 'l', label: 'Paid leave / Half days', children: `${a.paidLeave ?? 0} / ${a.halfDays ?? 0}` },
        { key: 'tr', label: 'Trips / KM', children: `${a.trips ?? 0} / ${a.km ?? 0}` },
      ]} />
      <Row gutter={12} style={{ marginTop: 12 }}>
        <Col xs={24} lg={12}>
          <Card size="small" title="Earnings"><Table size="small" rowKey="code" pagination={false} dataSource={lines('EARNING')} columns={cols} /></Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title="Deductions"><Table size="small" rowKey="code" pagination={false} dataSource={lines('DEDUCTION')} columns={cols} /></Card>
          {lines('EMPLOYER_CONTRIBUTION').length > 0 && (
            <Card size="small" title="Employer contribution (not deducted)" style={{ marginTop: 12 }}><Table size="small" rowKey="code" pagination={false} dataSource={lines('EMPLOYER_CONTRIBUTION')} columns={cols} /></Card>
          )}
        </Col>
      </Row>
      <Row gutter={12} style={{ marginTop: 12 }}>
        <Col span={8}><Statistic title="Gross" value={formatINR(totals.gross)} /></Col>
        <Col span={8}><Statistic title="Deductions" value={formatINR(totals.deductions)} valueStyle={{ color: '#cf1322' }} /></Col>
        <Col span={8}><Statistic title="Net Pay" value={formatINR(totals.net)} valueStyle={{ color: '#389e0d', fontWeight: 700 }} /></Col>
      </Row>
      {data.netInWords && <Typography.Text type="secondary" italic>{data.netInWords}</Typography.Text>}
    </div>
  );
}

interface RunParams {
  category: Cat;
  mode: 'MONTH' | 'RANGE';
  month: number;
  year: number;
  from?: string;
  to?: string;
  templateId?: string;
  workingDays?: number;
  holidayPaid?: boolean;
  overwrite: boolean;
}

function RunInputs({ v, set, person, onPerson }: { v: RunParams; set: (p: Partial<RunParams>) => void; person?: string; onPerson?: (id?: string) => void }) {
  const people = useQuery({ queryKey: ['payroll-people', v.category], queryFn: async () => (await api.get('/payroll/people', { params: { category: v.category } })).data as any[] });
  return (
    <Space wrap align="end">
      <div><div style={lbl}>Category</div><Segmented value={v.category} onChange={(c) => { set({ category: c as Cat, templateId: undefined }); onPerson?.(undefined); }} options={CATS} /></div>
      {onPerson && (
        <div>
          <div style={lbl}>Person</div>
          <Select showSearch optionFilterProp="label" style={{ width: 240 }} value={person} onChange={onPerson} loading={people.isLoading} placeholder="Select"
            options={(people.data ?? []).map((p) => ({ value: p.id, label: `${p.name} (${p.code})${p.assignment ? '' : ' — no template'}`, disabled: !p.assignment }))} />
        </div>
      )}
      <div><div style={lbl}>Cycle</div><Segmented value={v.mode} onChange={(m) => set({ mode: m as any })} options={[{ value: 'MONTH', label: 'Calendar month' }, { value: 'RANGE', label: 'Custom range' }]} /></div>
      {v.mode === 'MONTH' ? (
        <div><div style={lbl}>Month</div><DatePicker picker="month" format="MMM YYYY" allowClear={false} value={dayjs(`${v.year}-${String(v.month).padStart(2, '0')}-01`)} onChange={(d) => d && set({ month: d.month() + 1, year: d.year() })} /></div>
      ) : (
        <div><div style={lbl}>Range</div><DatePicker.RangePicker format={DATE_FMT} value={v.from && v.to ? [dayjs(v.from), dayjs(v.to)] : null} onChange={(r) => r?.[0] && r[1] && set({ from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD'), month: r[1].month() + 1, year: r[1].year() })} /></div>
      )}
      <div><div style={lbl}>Template (optional)</div><RefSelect resource="payroll-templates" value={v.templateId} onChange={(t) => set({ templateId: t ?? undefined })} params={{ 'f.forCategory': v.category }} placeholder="As assigned" style={{ width: 200 }} /></div>
      <div><div style={lbl}>Working days override</div><InputNumber min={1} max={31} value={v.workingDays} onChange={(x) => set({ workingDays: x ?? undefined })} placeholder="Template" style={{ width: 130 }} /></div>
      <div><div style={lbl}>Holidays</div><Select value={v.holidayPaid === undefined ? 'tpl' : v.holidayPaid ? 'paid' : 'unpaid'} onChange={(x) => set({ holidayPaid: x === 'tpl' ? undefined : x === 'paid' })} style={{ width: 130 }} options={[{ value: 'tpl', label: 'As template' }, { value: 'paid', label: 'Paid' }, { value: 'unpaid', label: 'Unpaid' }]} /></div>
      <Checkbox checked={v.overwrite} onChange={(e) => set({ overwrite: e.target.checked })}>Overwrite existing</Checkbox>
    </Space>
  );
}
const lbl: React.CSSProperties = { fontSize: 12, color: '#8c8c8c', marginBottom: 2 };

function useRunParams() {
  const prev = dayjs().subtract(1, 'month');
  const [v, setV] = useState<RunParams>({ category: 'DRIVER', mode: 'MONTH', month: prev.month() + 1, year: prev.year(), overwrite: false });
  return { v, set: (p: Partial<RunParams>) => setV((o) => ({ ...o, ...p })) };
}

function Individual() {
  const { v, set } = useRunParams();
  const [personId, setPerson] = useState<string>();
  const [preview, setPreview] = useState<any>();
  const [saved, setSaved] = useState<any>();
  const [busy, setBusy] = useState<string | null>(null);
  const { message } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const run = async (kind: 'preview' | 'generate') => {
    if (!personId) return message.warning('Select a person');
    setBusy(kind);
    try {
      const { data } = await api.post(`/payroll/${kind}`, { ...v, personId });
      if (kind === 'preview') {
        setPreview(data);
        setSaved(undefined);
      } else {
        setSaved(data);
        message.success(`Payslip ${data.payslipNo} saved · net ${formatINR(data.net)}`);
        inv('payslips');
      }
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <RunInputs v={v} set={(p) => { set(p); setPreview(undefined); }} person={personId} onPerson={(id) => { setPerson(id); setPreview(undefined); }} />
      <Space style={{ marginTop: 16 }}>
        <Button icon={<CalculatorOutlined />} loading={busy === 'preview'} onClick={() => run('preview')}>Preview Calculation</Button>
        {can('payroll.run', 'add') && <Button type="primary" icon={<CheckOutlined />} disabled={!preview} loading={busy === 'generate'} onClick={() => run('generate')}>Generate & Save</Button>}
        {saved && <Button icon={<FilePdfOutlined />} onClick={() => download(`/payroll/payslips/${saved.payslipId}/pdf`, {}, `${saved.payslipNo}.pdf`)}>Payslip PDF</Button>}
      </Space>
      <Divider />
      {preview ? <PayslipView data={preview} /> : <Empty description="Choose a person and period, then Preview Calculation" />}
    </Card>
  );
}

function Bulk() {
  const { v, set } = useRunParams();
  const [res, setRes] = useState<any>();
  const [busy, setBusy] = useState(false);
  const { message } = App.useApp();
  const inv = useInvalidate();
  return (
    <Card>
      <RunInputs v={v} set={set} />
      <Alert style={{ marginTop: 12 }} type="info" showIcon message="Generates a payslip for every active person in the category who has a salary template assigned. Attendance, trips/KM and advance recoveries are pulled automatically." />
      <Button style={{ marginTop: 12 }} type="primary" icon={<ThunderboltOutlined />} loading={busy} onClick={async () => {
        setBusy(true);
        try {
          const { data } = await api.post('/payroll/bulk', v);
          setRes(data);
          message.success(`${data.generated} payslip(s) generated`);
          inv('payslips');
        } catch (e) {
          message.error(errMsg(e));
        } finally {
          setBusy(false);
        }
      }}>Generate all</Button>
      {res && (
        <>
          <Space style={{ margin: '12px 0' }}>
            <Tag color="success">{res.generated} generated</Tag>
            <Tag color={res.failed ? 'error' : 'default'}>{res.failed} failed</Tag>
            <Tag color="blue">Total net {formatINR(res.totalNet)}</Tag>
          </Space>
          <Table size="small" rowKey="personId" pagination={false} dataSource={res.results} columns={[
            { title: 'Name', dataIndex: 'name' },
            { title: 'Payslip', dataIndex: 'payslipNo' },
            { title: 'Net', dataIndex: 'net', align: 'right', render: (n: number) => (n !== undefined ? formatINR(n) : '') },
            { title: 'Result', key: 'r', render: (_: any, r: any) => (r.ok ? <Tag color="success">OK</Tag> : <Typography.Text type="danger">{r.error}</Typography.Text>) },
          ]} />
        </>
      )}
    </Card>
  );
}

function Assign() {
  const [category, setCategory] = useState<Cat>('DRIVER');
  const navigate = useNavigate();
  const people = useQuery({ queryKey: ['payroll-people', category], queryFn: async () => (await api.get('/payroll/people', { params: { category } })).data as any[] });
  const missing = people.data?.filter((p) => !p.assignment).length ?? 0;
  return (
    <Card>
      <Space style={{ marginBottom: 12 }} wrap>
        <Segmented value={category} onChange={(c) => setCategory(c as Cat)} options={CATS} />
        {missing > 0 && <Tag color="orange">{missing} without a template</Tag>}
        <Button onClick={() => navigate('/payroll/assignments')}>All assignments / bulk upload</Button>
      </Space>
      <Table size="small" rowKey="id" loading={people.isLoading} pagination={false} dataSource={people.data} columns={[
        { title: 'Name', dataIndex: 'name' },
        { title: 'ID', dataIndex: 'code' },
        { title: 'Template', key: 't', render: (_: any, p: any) => (p.assignment ? p.assignment.template : <Tag color="orange">Not assigned</Tag>) },
        { title: 'Monthly Basic', key: 'b', align: 'right', render: (_: any, p: any) => (p.assignment ? formatINR(p.assignment.basicMonthly) : '—') },
        { title: 'Effective From', key: 'e', render: (_: any, p: any) => (p.assignment ? formatDate(p.assignment.effectiveFrom) : '—') },
        {
          title: '',
          key: 'a',
          render: (_: any, p: any) => (
            <Button size="small" icon={<EditOutlined />} onClick={() => navigate(p.assignment ? `/payroll/assignments/${p.assignment.id}/edit` : `/payroll/assignments/new?category=${category}&${category === 'DRIVER' ? 'driverId' : category === 'EMPLOYEE' ? 'employeeId' : 'supervisorId'}=${p.id}&basicMonthly=${Math.round(p.salary * 0.6) || ''}&effectiveFrom=${dayjs().startOf('month').format('YYYY-MM-DD')}`)}>
              {p.assignment ? 'Change' : 'Assign'}
            </Button>
          ),
        },
      ]} />
    </Card>
  );
}

function History() {
  const [year, setYear] = useState(dayjs().year());
  const [view, setView] = useState<string>();
  const { message } = App.useApp();
  const inv = useInvalidate();
  const sum = useQuery({ queryKey: ['payroll-summary', year], queryFn: async () => (await api.get('/payroll/summary', { params: { year } })).data as any[] });
  const slip = useQuery({ queryKey: ['payslip', view], enabled: !!view, queryFn: async () => (await api.get(`/payroll/payslips/${view}`)).data });
  const chart = useMemo(() => {
    const m: Record<number, any> = {};
    for (const r of sum.data ?? []) {
      m[r.month] ??= { month: dayjs(`${year}-${String(r.month).padStart(2, '0')}-01`).format('MMM') };
      m[r.month][r.category] = r.net;
    }
    return Object.values(m);
  }, [sum.data, year]);
  return (
    <div>
      <Card size="small" style={{ marginBottom: 12 }} title="Monthly net pay" extra={<DatePicker picker="year" value={dayjs(`${year}-01-01`)} onChange={(d) => d && setYear(d.year())} allowClear={false} />}>
        {chart.length ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chart}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis tickFormatter={(v) => formatINRCompact(v)} />
              <RTooltip formatter={(v: number) => formatINR(v)} />
              <Legend />
              <Bar dataKey="DRIVER" name="Drivers" stackId="a" fill="#1677ff" />
              <Bar dataKey="EMPLOYEE" name="Employees" stackId="a" fill="#13c2c2" />
              <Bar dataKey="SUPERVISOR" name="Supervisors" stackId="a" fill="#722ed1" />
            </BarChart>
          </ResponsiveContainer>
        ) : <Empty description="No payslips this year" />}
      </Card>
      <ListPage
        resource="payslips"
        basePath="/payroll/run"
        title="Payslips"
        hideAdd
        render={{ status: (r) => <Tag color={r.status === 'PAID' ? 'success' : 'blue'}>{r.status}</Tag> }}
        rowActions={[
          { key: 'v', icon: <EyeOutlined />, label: 'View payslip', onClick: (r) => setView(r.id) },
          { key: 'p', icon: <FilePdfOutlined />, label: 'Payslip PDF', onClick: (r) => download(`/payroll/payslips/${r.id}/pdf`, {}, `${r.payslipNo}.pdf`).catch((e) => message.error(errMsg(e))) },
          { key: 'm', icon: <CheckOutlined />, label: 'Toggle paid', onClick: async (r) => { await api.post(`/payroll/payslips/${r.id}/mark-paid`); inv('payslips'); } },
        ]}
      />
      <Drawer open={!!view} onClose={() => setView(undefined)} width={Math.min(900, window.innerWidth)} title={slip.data?.payslipNo}
        extra={slip.data && <Button icon={<FilePdfOutlined />} onClick={() => download(`/payroll/payslips/${view}/pdf`, {}, `${slip.data.payslipNo}.pdf`)}>PDF</Button>}>
        {slip.data && <PayslipView data={slip.data} />}
      </Drawer>
    </div>
  );
}

export function RunPayroll() {
  return (
    <div>
      <PageTitle title="Run Payroll" />
      <Tabs
        destroyInactiveTabPane
        items={[
          { key: 'i', label: 'Individual', children: <Individual /> },
          { key: 'b', label: 'Bulk Generation', children: <Bulk /> },
          { key: 'a', label: 'Assign Salary Template', children: <Assign /> },
          { key: 'h', label: 'History & Monthly Reports', children: <History /> },
        ]}
      />
    </div>
  );
}

export const AssignmentsList = () => <ListPage resource="salary-assignments" basePath="/payroll/assignments" />;
export const AssignmentForm = () => <FormWizard resource="salary-assignments" basePath="/payroll/run" />;

export { Result };
