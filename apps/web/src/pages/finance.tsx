import { ArrowDownOutlined, ArrowUpOutlined, CheckOutlined, DownloadOutlined, OrderedListOutlined, PlusOutlined, SettingOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, DatePicker, Form, InputNumber, List, Modal, Segmented, Space, Table, Tabs, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDate, formatINR, formatINRCompact } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DATE_FMT } from '../components/display';
import { ExportButtons } from '../components/ExportButtons';
import { DateInput, RefSelect } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

export const payTag = (s: string) => <Tag color={s === 'PAID' ? 'success' : s === 'PARTIAL' ? 'warning' : 'error'}>{s === 'UNPAID' ? 'Not Paid' : s[0] + s.slice(1).toLowerCase()}</Tag>;

// ───────────── Expenses: category tabs + per-category list ─────────────

function SortCategories({ open, onClose, cats }: { open: boolean; onClose: () => void; cats: any[] }) {
  const [order, setOrder] = useState<any[]>([]);
  const { message } = App.useApp();
  const qc = useQueryClient();
  useEffect(() => setOrder(cats), [cats, open]);
  const move = (i: number, d: number) => {
    const o = [...order];
    [o[i], o[i + d]] = [o[i + d], o[i]];
    setOrder(o);
  };
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="Sort Categories"
      onOk={async () => {
        try {
          await api.put('/expenses/categories/order', { ids: order.map((c) => c.id) });
          message.success('Order saved');
          qc.invalidateQueries({ queryKey: ['exp-cats'] });
          onClose();
        } catch (e) {
          message.error(errMsg(e));
        }
      }}
    >
      <List
        dataSource={order}
        renderItem={(c, i) => (
          <List.Item actions={[<Button key="u" size="small" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, -1)} />, <Button key="d" size="small" icon={<ArrowDownOutlined />} disabled={i === order.length - 1} onClick={() => move(i, 1)} />]}>
            {c.name}
          </List.Item>
        )}
      />
    </Modal>
  );
}

export function ExpensesPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const { message, modal } = App.useApp();
  const inv = useInvalidate();
  const cats = useQuery({ queryKey: ['exp-cats'], queryFn: async () => (await api.get('/expenses/categories/summary')).data as any[] });
  const [active, setActive] = useState<string>('all');
  const [sortOpen, setSortOpen] = useState(false);

  const bulk = (ids: string[], clear: () => void) => (
    <Space>
      {(['PAID', 'UNPAID'] as const).map((s) => (
        <Button
          key={s}
          size="small"
          icon={<CheckOutlined />}
          onClick={() =>
            modal.confirm({
              title: `Mark ${ids.length} expense(s) as ${s === 'PAID' ? 'Paid' : 'Not Paid'}?`,
              onOk: async () => {
                try {
                  const { data } = await api.post('/expenses/payment-status', { ids, status: s });
                  message.success(`${data.updated} marked ${data.label} (${data.total})`);
                  clear();
                  inv('expenses');
                  cats.refetch();
                } catch (e) {
                  message.error(errMsg(e));
                }
              },
            })
          }
        >
          Mark {s === 'PAID' ? 'Paid' : 'Not Paid'}
        </Button>
      ))}
    </Space>
  );

  const list = (categoryId?: string) => (
    <ListPage
      key={categoryId ?? 'all'}
      resource="expenses"
      basePath="/expenses"
      title={categoryId ? cats.data?.find((c) => c.id === categoryId)?.name : 'All Expenses'}
      baseParams={categoryId ? { categoryId } : undefined}
      addQuery={categoryId ? `categoryId=${categoryId}` : undefined}
      attachmentEntity="Expense"
      docTypes={['Bill', 'Photo']}
      bulkActions={bulk}
      render={{ paymentStatus: (r) => payTag(r.paymentStatus), billStatus: (r) => <Tag color={r.billStatus === 'Uploaded' ? 'blue' : 'default'}>{r.billStatus}</Tag> }}
    />
  );

  return (
    <div>
      <Tabs
        activeKey={active}
        onChange={setActive}
        type="card"
        tabBarExtraContent={
          can('expenses', 'edit') && (
            <Space>
              <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/expenses/categories/new')}>Add Category</Button>
              <Button size="small" icon={<OrderedListOutlined />} onClick={() => setSortOpen(true)}>Sort Categories</Button>
              <Button size="small" icon={<SettingOutlined />} onClick={() => navigate('/expenses/categories')} />
            </Space>
          )
        }
        items={[
          { key: 'all', label: 'All', children: active === 'all' && list() },
          ...(cats.data ?? []).map((c) => ({
            key: c.id,
            label: (
              <span>
                {c.name} <Typography.Text type="secondary" style={{ fontSize: 11 }}>({c.count})</Typography.Text>
              </span>
            ),
            children: active === c.id && list(c.id),
          })),
        ]}
      />
      <SortCategories open={sortOpen} onClose={() => setSortOpen(false)} cats={cats.data ?? []} />
    </div>
  );
}
export const ExpenseForm = () => <FormWizard resource="expenses" basePath="/expenses" attachmentEntity="Expense" docTypes={['Bill', 'Photo']} stayAfterCreate />;
export const ExpenseCategoriesList = () => <ListPage resource="expense-categories" basePath="/expenses/categories" title="Expense Categories" />;
export const ExpenseCategoryForm = () => <FormWizard resource="expense-categories" basePath="/expenses/categories" />;

// ───────────── Day Book ─────────────

function OpeningBalance({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const { message } = App.useApp();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Set Opening Balance</Button>
      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        title="Add / Set Opening Balance"
        onOk={async () => {
          const v = await form.validateFields();
          try {
            await api.put('/daybook/opening', v);
            message.success('Opening balance saved');
            setOpen(false);
            onDone();
          } catch (e) {
            message.error(errMsg(e));
          }
        }}
      >
        <Form form={form} layout="vertical" initialValues={{ date: dayjs().startOf('month').format('YYYY-MM-DD') }}>
          <Form.Item name="bankAccountId" label="Account / Book" rules={[{ required: true }]}>
            <RefSelect resource="bank-accounts" />
          </Form.Item>
          <Form.Item name="amount" label="Opening balance (₹)" rules={[{ required: true }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="date" label="As on" rules={[{ required: true }]}>
            <DateInput />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

export function DayBookPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const { message } = App.useApp();
  const [range, setRange] = useState<[string, string]>([dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')]);
  const [bankAccountId, setBank] = useState<string>();
  const [view, setView] = useState<'days' | 'ledger' | 'entries'>('days');
  const params = { from: range[0], to: range[1], bankAccountId };
  const st = useQuery({ queryKey: ['daybook-st', params], queryFn: async () => (await api.get('/daybook/statement', { params })).data });
  const s = st.data;
  const money = (v: number) => (v ? formatINR(v, 2) : '');
  return (
    <div>
      <PageTitle
        title="Day Book"
        extra={
          <>
            {can('daybook', 'edit') && <OpeningBalance onDone={() => st.refetch()} />}
            {can('daybook', 'export') && (
              <>
                <ExportButtons url="/r/daybook/export" params={{ from: range[0], to: range[1], bankAccountId }} name="daybook" />
                <Button icon={<DownloadOutlined />} onClick={() => download('/daybook/statement/pdf', { ...params, view: view === 'days' ? 'days' : 'ledger' }, 'daybook.pdf').catch((e) => message.error(errMsg(e)))}>
                  Statement PDF
                </Button>
              </>
            )}
            {can('daybook', 'add') && <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/daybook/new')}>New Entry</Button>}
          </>
        }
      />
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <DatePicker.RangePicker format={DATE_FMT} value={[dayjs(range[0]), dayjs(range[1])]} allowClear={false} onChange={(r) => r?.[0] && r[1] && setRange([r[0].format('YYYY-MM-DD'), r[1].format('YYYY-MM-DD')])} />
          <RefSelect resource="bank-accounts" value={bankAccountId} onChange={setBank} placeholder="All books (cash + bank)" style={{ width: 240 }} />
          <Segmented value={view} onChange={(v) => setView(v as any)} options={[{ label: 'Day-wise Statement', value: 'days' }, { label: 'Detailed Ledger', value: 'ledger' }, { label: 'Entries', value: 'entries' }]} />
        </Space>
      </Card>
      <TileGrid
        loading={st.isLoading}
        tiles={[
          { key: 'o', label: 'Opening Balance', value: formatINRCompact(s?.opening ?? 0), sub: formatDate(range[0]), color: 'blue' },
          { key: 'c', label: 'Total Credits', value: formatINRCompact(s?.credits ?? 0), color: 'green' },
          { key: 'd', label: 'Total Debits', value: formatINRCompact(s?.debits ?? 0), color: 'red' },
          { key: 'cl', label: 'Closing Balance', value: formatINRCompact(s?.closing ?? 0), sub: formatDate(range[1]), color: 'purple' },
        ]}
      />
      {view === 'entries' ? (
        <ListPage resource="daybook" basePath="/daybook" title="Entries" baseParams={{ from: range[0], to: range[1], ...(bankAccountId ? { bankAccountId } : {}) }} />
      ) : (
        <Card size="small">
          <Table
            size="small"
            rowKey={view === 'days' ? 'date' : 'id'}
            loading={st.isFetching}
            pagination={view === 'ledger' ? { pageSize: 100, size: 'small' } : false}
            scroll={{ x: 'max-content' }}
            dataSource={view === 'days' ? s?.days : s?.ledger}
            summary={() =>
              s && (
                <Table.Summary.Row style={{ fontWeight: 600, background: '#fafafa' }}>
                  <Table.Summary.Cell index={0} colSpan={view === 'days' ? 2 : 5}>Total</Table.Summary.Cell>
                  <Table.Summary.Cell index={1} align="right">{formatINR(s.credits, 2)}</Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">{formatINR(s.debits, 2)}</Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right">{formatINR(s.closing, 2)}</Table.Summary.Cell>
                </Table.Summary.Row>
              )
            }
            columns={
              view === 'days'
                ? [
                    { title: 'Date', dataIndex: 'date', render: formatDate },
                    { title: 'Opening', dataIndex: 'opening', align: 'right', render: (v: number) => formatINR(v, 2) },
                    { title: 'Credit', dataIndex: 'credit', align: 'right', render: money },
                    { title: 'Debit', dataIndex: 'debit', align: 'right', render: money },
                    { title: 'Closing', dataIndex: 'closing', align: 'right', render: (v: number) => <b>{formatINR(v, 2)}</b> },
                  ]
                : [
                    { title: 'Date', dataIndex: 'entryDate', render: formatDate },
                    { title: 'Category', dataIndex: 'category' },
                    { title: 'Description', dataIndex: 'description' },
                    { title: 'Account', dataIndex: 'account' },
                    { title: 'Ref', dataIndex: 'reference' },
                    { title: 'Credit', dataIndex: 'credit', align: 'right', render: (v: number) => <span style={{ color: '#389e0d' }}>{money(v)}</span> },
                    { title: 'Debit', dataIndex: 'debit', align: 'right', render: (v: number) => <span style={{ color: '#cf1322' }}>{money(v)}</span> },
                    { title: 'Balance', dataIndex: 'balance', align: 'right', render: (v: number) => formatINR(v, 2) },
                  ]
            }
          />
        </Card>
      )}
    </div>
  );
}
export const DayBookForm = () => <FormWizard resource="daybook" basePath="/daybook" />;

export const BankAccountsList = () => <ListPage resource="bank-accounts" basePath="/bank-accounts" />;
export const BankAccountForm = () => <FormWizard resource="bank-accounts" basePath="/bank-accounts" />;
