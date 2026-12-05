import { CheckCircleOutlined, DollarOutlined, ScheduleOutlined, SwapOutlined, UndoOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Drawer, Form, Input, InputNumber, Modal, Row, Space, Table, Tabs, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatINR, formatINRCompact } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DateRangeQuick, quickRange, type DateRange } from '../components/DateRangeQuick';
import { VehicleNo } from '../components/display';
import { DateInput, RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

const EMI_COLOR: Record<string, string> = { PAID: 'success', DUE: 'default', OVERDUE: 'error' };

// ───────────── Loan dashboard ─────────────

export function LoanDashboard() {
  const [range, setRange] = useState<DateRange>(quickRange('month'));
  const q = useQuery({ queryKey: ['loan-dash', range.from, range.to], queryFn: async () => (await api.get('/loans/dashboard', { params: { from: range.from, to: range.to } })).data });
  const d = q.data;
  return (
    <div>
      <PageTitle title="Loan Dashboard" extra={<DateRangeQuick value={range} onChange={setRange} />} />
      <TileGrid
        loading={q.isLoading}
        tiles={[
          { key: 'due', label: 'EMI Due this Period', value: formatINRCompact(d?.dueThisPeriod.amount ?? 0), sub: `${d?.dueThisPeriod.count ?? 0} EMIs`, color: 'blue' },
          { key: 'paid', label: 'Paid', value: formatINRCompact(d?.paid.amount ?? 0), sub: `${d?.paid.count ?? 0} EMIs`, color: 'green' },
          { key: 'od', label: 'Overdue', value: formatINRCompact(d?.overdue.amount ?? 0), sub: `${d?.overdue.count ?? 0} EMIs`, color: 'red' },
          { key: 'out', label: 'Outstanding Principal', value: formatINRCompact(d?.outstanding ?? 0), sub: `${d?.activeLoans ?? 0} active loans`, color: 'purple' },
          { key: 'emi', label: 'Monthly EMI Outgo', value: formatINRCompact(d?.monthlyEmi ?? 0), color: 'orange' },
        ]}
      />
      {d && (
        <Row gutter={[12, 12]}>
          <Col xs={24} xl={15}>
            <Card size="small" title="EMI schedule — principal vs interest (6 months back, 6 ahead)">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={d.chart.map((m: any) => ({ ...m, label: dayjs(m.month + '-01').format('MMM YY') }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis tickFormatter={(v) => formatINRCompact(v)} />
                  <RTooltip formatter={(v: number) => formatINR(v)} />
                  <Legend />
                  <Bar dataKey="principal" name="Principal" stackId="a" fill="#1677ff" />
                  <Bar dataKey="interest" name="Interest" stackId="a" fill="#fa8c16" />
                  <Bar dataKey="paid" name="Paid" fill="#52c41a" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </Col>
          <Col xs={24} xl={9}>
            <Card size="small" title="Outstanding by lender">
              <Table size="small" rowKey="banker" pagination={false} dataSource={d.byBanker} columns={[{ title: 'Lender', dataIndex: 'banker' }, { title: 'Outstanding', dataIndex: 'amount', align: 'right', render: (v: number) => formatINR(v) }]} />
            </Card>
          </Col>
          <Col span={24}>
            <Card size="small" title={`Overdue EMIs (${d.overdueList.length})`}>
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={d.overdueList}
                locale={{ emptyText: 'No overdue EMIs' }}
                columns={[
                  { title: 'Loan', dataIndex: 'loanUid' },
                  { title: 'Lender', dataIndex: 'banker' },
                  { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => (v ? <VehicleNo value={v} /> : '—') },
                  { title: 'EMI #', dataIndex: 'installmentNo' },
                  { title: 'Due', dataIndex: 'dueDate', render: formatDate },
                  { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: number) => formatINR(v) },
                  { title: 'Days late', dataIndex: 'daysLate', render: (v: number) => <Tag color="red">{v}</Tag> },
                ]}
              />
            </Card>
          </Col>
        </Row>
      )}
    </div>
  );
}

// ───────────── Loans list + schedule ─────────────

function ScheduleDrawer({ loan, onClose }: { loan: any; onClose: () => void }) {
  const { message, modal } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const q = useQuery({ queryKey: ['schedule', loan?.id], enabled: !!loan, queryFn: async () => (await api.get(`/loans/${loan.id}/schedule`)).data as any[] });
  const [pay, setPay] = useState<any>();
  const [form] = Form.useForm();
  const firstUnpaid = q.data?.find((e) => e.status !== 'PAID');
  const lastPaid = [...(q.data ?? [])].reverse().find((e) => e.status === 'PAID');
  return (
    <Drawer open={!!loan} onClose={onClose} width={Math.min(900, window.innerWidth)} title={loan && `EMI schedule · ${loan.loanUid} · ${loan.banker}`}>
      {loan && (
        <Space wrap style={{ marginBottom: 12 }}>
          <Tag>Loan {formatINR(loan.principal)}</Tag>
          <Tag>{loan.interestPct}% p.a.</Tag>
          <Tag>{loan.tenureMonths} months</Tag>
          <Tag color="blue">EMI {formatINR(loan.emiAmount)}</Tag>
          <Tag color="purple">Outstanding {formatINR(loan.outstanding)}</Tag>
        </Space>
      )}
      <Table
        size="small"
        rowKey="id"
        loading={q.isLoading}
        pagination={{ pageSize: 24, size: 'small' }}
        dataSource={q.data}
        rowClassName={(r) => (r.id === firstUnpaid?.id ? 'ant-table-row-selected' : '')}
        columns={[
          { title: '#', dataIndex: 'installmentNo', width: 50 },
          { title: 'Due Date', dataIndex: 'dueDate', render: formatDate },
          { title: 'Opening', dataIndex: 'openingBal', align: 'right', render: (v: number) => formatINR(v) },
          { title: 'Principal', dataIndex: 'principal', align: 'right', render: (v: number) => formatINR(v) },
          { title: 'Interest', dataIndex: 'interest', align: 'right', render: (v: number) => formatINR(v) },
          { title: 'EMI', dataIndex: 'emiAmount', align: 'right', render: (v: number) => formatINR(v) },
          { title: 'Closing', dataIndex: 'closingBal', align: 'right', render: (v: number) => formatINR(v) },
          { title: 'Status', dataIndex: 'status', render: (s: string, r: any) => <Tag color={EMI_COLOR[s]}>{s}{r.paidDate ? ` · ${formatDate(r.paidDate)}` : ''}</Tag> },
          {
            title: '',
            key: 'a',
            render: (_: any, r: any) =>
              can('loans', 'edit') &&
              (r.id === firstUnpaid?.id ? (
                <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => { form.setFieldsValue({ paidDate: dayjs().format('YYYY-MM-DD'), amount: r.emiAmount, paymentRef: '', bankAccountId: undefined }); setPay(r); }}>
                  Mark paid
                </Button>
              ) : r.id === lastPaid?.id ? (
                <Button
                  size="small"
                  icon={<UndoOutlined />}
                  onClick={() =>
                    modal.confirm({
                      title: `Undo payment of EMI #${r.installmentNo}?`,
                      onOk: async () => {
                        try {
                          await api.post(`/loans/emi/${r.id}/unpay`);
                          q.refetch();
                          inv('loans');
                        } catch (e) {
                          message.error(errMsg(e));
                        }
                      },
                    })
                  }
                >
                  Undo
                </Button>
              ) : null),
          },
        ]}
      />
      <Modal
        open={!!pay}
        onCancel={() => setPay(undefined)}
        title={pay && `Mark EMI #${pay.installmentNo} paid`}
        onOk={async () => {
          const v = await form.validateFields();
          try {
            const { data } = await api.post(`/loans/emi/${pay.id}/pay`, v);
            message.success(data.closed ? 'Last EMI paid — loan closed' : 'EMI marked paid');
            setPay(undefined);
            q.refetch();
            inv('loans');
          } catch (e) {
            message.error(errMsg(e));
          }
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="paidDate" label="Paid on" rules={[{ required: true }]}><DateInput /></Form.Item>
          <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true }]}><InputNumber min={1} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="paymentRef" label="Payment reference (NACH / UTR)"><Input /></Form.Item>
          <Form.Item name="bankAccountId" label="Post to Day Book from account (optional)"><RefSelect resource="bank-accounts" /></Form.Item>
        </Form>
      </Modal>
    </Drawer>
  );
}

function CompareModal({ ids, onClose }: { ids: string[] | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['loan-compare', ids], enabled: !!ids, queryFn: async () => (await api.get('/loans/compare', { params: { ids: ids!.join(',') } })).data as any[] });
  const rows: [string, (l: any) => React.ReactNode][] = [
    ['Lender', (l) => l.banker], ['Vehicle', (l) => (l.vehicle ? <VehicleNo value={l.vehicle} /> : '—')], ['Loan amount', (l) => formatINR(l.principal)], ['Interest', (l) => `${l.interestPct}%`],
    ['Tenure', (l) => `${l.tenureMonths} months`], ['EMI', (l) => formatINR(l.emiAmount)], ['Total interest', (l) => formatINR(l.totalInterest)], ['Total payable', (l) => formatINR(l.totalPayable)],
    ['Interest as % of loan', (l) => `${l.effectiveCostPct}%`], ['Paid EMIs', (l) => `${l.paidEmis} (${formatINR(l.paidAmount)})`], ['Outstanding', (l) => formatINR(l.outstanding)], ['Period', (l) => `${formatDate(l.startDate)} – ${formatDate(l.endDate)}`],
  ];
  return (
    <Modal open={!!ids} onCancel={onClose} footer={null} width={Math.min(900, window.innerWidth)} title="Compare Loans">
      <Table
        size="small"
        loading={q.isLoading}
        pagination={false}
        rowKey={(r: any) => r[0]}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        columns={[{ title: '', key: 'k', render: (_: any, r: any) => <b>{r[0]}</b> }, ...(q.data ?? []).map((l) => ({ title: l.loanUid, key: l.id, render: (_: any, r: any) => r[1](l) }))]}
      />
    </Modal>
  );
}

function VehicleMapping() {
  const q = useQuery({ queryKey: ['loan-mapping'], queryFn: async () => (await api.get('/loans/vehicle-mapping')).data as any[] });
  const mapped = q.data?.filter((v) => v.mapped).length ?? 0;
  return (
    <>
      <TileGrid tiles={[{ key: 'm', label: 'Mapped vehicles', value: mapped, color: 'green' }, { key: 'n', label: 'Not mapped', value: (q.data?.length ?? 0) - mapped, color: 'orange' }, { key: 'w', label: 'Financed but no loan', value: q.data?.filter((v) => v.warning).length ?? 0, color: 'red' }]} />
      <Table
        size="small"
        rowKey="id"
        loading={q.isLoading}
        pagination={false}
        dataSource={q.data}
        columns={[
          { title: 'Vehicle', dataIndex: 'vehicle', render: (v: string) => <VehicleNo value={v} /> },
          { title: 'Type', dataIndex: 'type' },
          { title: 'Site', dataIndex: 'site' },
          { title: 'RC Financier', dataIndex: 'financier', render: (v: string, r: any) => (r.isFinanced ? v || 'Yes' : '—') },
          { title: 'Loan(s)', key: 'l', render: (_: any, r: any) => (r.loans.length ? r.loans.map((l: any) => <Tag key={l.id} color="blue">{l.loanUid} · {l.banker} · {formatINR(l.emiAmount)}/m</Tag>) : <Tag>Not mapped</Tag>) },
          { title: '', dataIndex: 'warning', render: (w: string) => w && <Typography.Text type="danger">{w}</Typography.Text> },
        ]}
      />
    </>
  );
}

export function LoansPage() {
  const [loan, setLoan] = useState<any>();
  const [compare, setCompare] = useState<string[] | null>(null);
  const { message } = App.useApp();
  return (
    <>
      <Tabs
        items={[
          {
            key: 'l',
            label: 'Active Loans',
            children: (
              <ListPage
                resource="loans"
                basePath="/loans"
                attachmentEntity="Loan"
                docTypes={['Sanction letter', 'Agreement', 'Statement']}
                render={{ status: (r) => <Tag color={r.status === 'ACTIVE' ? 'blue' : 'success'}>{r.status}</Tag>, pendingEmis: (r) => <span>{r.pendingEmis}{r.overdueEmis ? <Tag color="red" style={{ marginLeft: 6 }}>{r.overdueEmis} overdue</Tag> : null}</span> }}
                rowActions={[{ key: 's', icon: <ScheduleOutlined />, label: 'EMI schedule / mark paid', onClick: setLoan }]}
                bulkActions={(ids) => (
                  <Button size="small" icon={<SwapOutlined />} onClick={() => (ids.length < 2 || ids.length > 4 ? message.warning('Select 2 to 4 loans to compare') : setCompare(ids))}>
                    Compare Loans
                  </Button>
                )}
              />
            ),
          },
          { key: 'm', label: 'Vehicle Loan Mapping', children: <Card><VehicleMapping /></Card> },
        ]}
      />
      <ScheduleDrawer loan={loan} onClose={() => setLoan(undefined)} />
      <CompareModal ids={compare} onClose={() => setCompare(null)} />
    </>
  );
}
export const LoanForm = () => (
  <div>
    <Alert style={{ marginBottom: 12 }} type="info" showIcon message="The EMI schedule is generated automatically (reducing balance). Terms are locked once any EMI is paid." />
    <FormWizard resource="loans" basePath="/loans" attachmentEntity="Loan" docTypes={['Sanction letter', 'Agreement', 'Statement']} />
  </div>
);

// ───────────── Advances ─────────────

export function AdvancesList() {
  const [rec, setRec] = useState<any>();
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const inv = useInvalidate();
  return (
    <>
      <ListPage
        resource="advances"
        basePath="/loans/advances"
        render={{ status: (r) => <Tag color={r.status === 'ACTIVE' ? 'blue' : 'success'}>{r.status}</Tag> }}
        rowActions={[{ key: 'r', icon: <DollarOutlined />, label: 'Record cash recovery', hidden: (r) => r.status !== 'ACTIVE', onClick: (r) => { form.setFieldsValue({ amount: Math.min(r.monthlyDeduction, r.outstanding), date: dayjs().format('YYYY-MM-DD') }); setRec(r); } }]}
      />
      <Modal
        open={!!rec}
        onCancel={() => setRec(undefined)}
        title={rec && `Recover ${rec.advanceRef} (outstanding ${formatINR(rec.outstanding)})`}
        onOk={async () => {
          const v = await form.validateFields();
          try {
            await api.post(`/advances/${rec.id}/recover`, v);
            message.success('Recovery recorded');
            setRec(undefined);
            inv('advances');
          } catch (e) {
            message.error(errMsg(e));
          }
        }}
      >
        <Typography.Paragraph type="secondary">Payroll recovers advances automatically each month; use this only for cash repaid directly.</Typography.Paragraph>
        <Form form={form} layout="vertical">
          <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true }]}><InputNumber min={1} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="date" label="Date" rules={[{ required: true }]}><DateInput /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}
export const AdvanceForm = () => <FormWizard resource="advances" basePath="/loans/advances" />;
