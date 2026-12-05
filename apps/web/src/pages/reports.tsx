import { DeleteOutlined, FileExcelOutlined, FilePdfOutlined, PlayCircleOutlined, PlusOutlined, SaveOutlined, SwapOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Checkbox, Col, DatePicker, Empty, Input, Menu, Row, Segmented, Select, Space, Switch, Table, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CUSTOM_REPORT_MODULES, formatDate, formatDateTime, formatINR, formatIndianNumber, RESOURCES } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { DATE_FMT } from '../components/display';
import { RefSelect } from '../components/FieldInput';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

/** Render a report cell by column type */
export function cell(type: string | undefined, v: any) {
  if (v === null || v === undefined || v === '') return '';
  if (type === 'money') return formatINR(v, 2);
  if (type === 'number') return typeof v === 'number' ? formatIndianNumber(v, Number.isInteger(v) ? 0 : 2) : v;
  if (type === 'date') return formatDate(v);
  if (type === 'datetime') return formatDateTime(v);
  return String(v);
}

function ReportTable({ rep, loading }: { rep: any; loading?: boolean }) {
  if (!rep) return <Empty style={{ padding: 40 }} />;
  return (
    <Table
      size="small"
      bordered
      loading={loading}
      rowKey={(_, i) => String(i)}
      dataSource={rep.rows}
      scroll={{ x: 'max-content', y: 'calc(100vh - 360px)' }}
      pagination={{ pageSize: 100, size: 'small', showTotal: (t) => `${t} rows` }}
      columns={[
        { title: 'S.No', key: '__s', width: 60, fixed: 'left', render: (_: any, __: any, i: number) => i + 1 },
        ...rep.columns.map((c: any, i: number) => ({
          title: c.label, dataIndex: c.key, key: c.key, fixed: i === 0 ? ('left' as const) : undefined, align: ['money', 'number'].includes(c.type) ? ('right' as const) : undefined,
          render: (v: any) => (c.key === 'profit' && typeof v === 'number' ? <span style={{ color: v < 0 ? '#cf1322' : '#389e0d', fontWeight: 600 }}>{cell(c.type, v)}</span> : cell(c.type, v)),
          sorter: (a: any, b: any) => (typeof a[c.key] === 'number' ? a[c.key] - b[c.key] : String(a[c.key] ?? '').localeCompare(String(b[c.key] ?? ''))),
        })),
      ]}
      summary={() =>
        rep.totals && (
          <Table.Summary fixed>
            <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
              <Table.Summary.Cell index={0}>Total</Table.Summary.Cell>
              {rep.columns.map((c: any, i: number) => (
                <Table.Summary.Cell key={c.key} index={i + 1} align="right">{rep.totals[c.key] !== undefined ? cell(c.type ?? 'number', rep.totals[c.key]) : ''}</Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          </Table.Summary>
        )
      }
    />
  );
}

export function ReportsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const list = useQuery({ queryKey: ['report-list'], queryFn: async () => (await api.get('/reports')).data as { key: string; title: string }[] });
  const [key, setKey] = useState('pnl');
  const [range, setRange] = useState<[string, string]>([dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')]);
  const [siteId, setSite] = useState<string>();
  const [search, setSearch] = useState('');
  const params = { from: range[0], to: range[1], siteId, search: search || undefined };
  const q = useQuery({ queryKey: ['report', key, params], queryFn: async () => (await api.get(`/reports/${key}`, { params })).data });
  const exp = (format: 'xlsx' | 'pdf') => download(`/reports/${key}`, { ...params, format }, `${key}.${format}`).catch((e) => message.error(errMsg(e)));
  return (
    <div>
      <PageTitle title="Reports" extra={can('reports', 'export') && <Space.Compact><Button icon={<FileExcelOutlined style={{ color: '#389e0d' }} />} onClick={() => exp('xlsx')}>Excel</Button><Button icon={<FilePdfOutlined style={{ color: '#cf1322' }} />} onClick={() => exp('pdf')}>PDF</Button></Space.Compact>} />
      <Row gutter={12}>
        <Col xs={24} lg={5}>
          <Card size="small" styles={{ body: { padding: 4 } }}>
            <Menu mode="inline" selectedKeys={[key]} onClick={(e) => setKey(e.key)} items={(list.data ?? []).map((r) => ({ key: r.key, label: r.title }))} style={{ borderInlineEnd: 0 }} />
          </Card>
        </Col>
        <Col xs={24} lg={19}>
          <Card size="small" style={{ marginBottom: 12 }}>
            <Space wrap>
              <Typography.Text strong>{q.data?.title ?? list.data?.find((r) => r.key === key)?.title}</Typography.Text>
              <DatePicker.RangePicker format={DATE_FMT} allowClear={false} value={[dayjs(range[0]), dayjs(range[1])]} onChange={(r) => r?.[0] && r[1] && setRange([r[0].format('YYYY-MM-DD'), r[1].format('YYYY-MM-DD')])} />
              <RefSelect resource="sites" value={siteId} onChange={setSite} placeholder="All sites" style={{ width: 190 }} />
              <Input.Search allowClear placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 200 }} />
            </Space>
          </Card>
          <Card size="small">{q.isError ? <Alert type="error" message={errMsg(q.error)} /> : <ReportTable rep={q.data} loading={q.isFetching} />}</Card>
        </Col>
      </Row>
    </div>
  );
}

// ───────────── Custom report builder ─────────────

interface Def {
  fields: string[];
  filters: { field: string; op: string; value: any }[];
  groupBy?: string | null;
  aggregates: { field: string; fn: string }[];
  orientation?: 'vertical' | 'horizontal';
}

export const CustomReportsList = () => {
  const navigate = useNavigate();
  return <ListPage resource="custom-reports" basePath="/reports/custom" title="Saved Custom Reports" hideAdd headerExtra={<Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/reports/custom/new')}>New report</Button>} rowActions={[{ key: 'o', icon: <PlayCircleOutlined />, label: 'Open / run', onClick: (r) => navigate(`/reports/custom/${r.id}/edit`) }]} />;
};

const OPS = [{ value: 'eq', label: '=' }, { value: 'ne', label: '≠' }, { value: 'contains', label: 'contains' }, { value: 'gt', label: '>' }, { value: 'gte', label: '≥' }, { value: 'lt', label: '<' }, { value: 'lte', label: '≤' }];

export function CustomReportBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { can } = useAuth();
  const [name, setName] = useState('');
  const [module, setModule] = useState('trips');
  const [def, setDef] = useState<Def>({ fields: [], filters: [], groupBy: null, aggregates: [], orientation: 'vertical' });
  const [range, setRange] = useState<[string, string] | null>(null);
  const [rep, setRep] = useState<any>();
  const [busy, setBusy] = useState(false);
  const fields = useMemo(() => (RESOURCES[module]?.fields ?? []).filter((f) => f.type !== 'children' && f.type !== 'password' && f.type !== 'multiref'), [module]);
  const numeric = fields.filter((f) => ['money', 'number'].includes(f.type));

  useEffect(() => {
    if (!id) return;
    api.get(`/custom-reports/${id}/definition`).then(({ data }) => {
      setName(data.name);
      setModule(data.module);
      setDef({ orientation: 'vertical', filters: [], aggregates: [], groupBy: null, ...data.definition });
    }).catch((e) => message.error(errMsg(e)));
  }, [id, message]);

  const body = (format = 'json') => ({ name: name || undefined, module, ...def, from: range?.[0], to: range?.[1], format });
  const run = async () => {
    setBusy(true);
    try {
      setRep((await api.post('/custom-reports/run', body())).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!name.trim()) return message.warning('Give the report a name');
    try {
      const { data } = await api.post('/custom-reports/save', { id, name, module, definition: def, isShared: true });
      message.success('Report saved');
      if (!id) navigate(`/reports/custom/${data.id}/edit`, { replace: true });
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const exportFile = async (format: 'xlsx' | 'pdf') => {
    try {
      const res = await api.post('/custom-reports/run', body(format), { responseType: 'blob' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.data);
      a.download = `${name || 'custom-report'}.${format}`;
      a.click();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const set = (p: Partial<Def>) => setDef((d) => ({ ...d, ...p }));

  // horizontal view = transpose (fields become rows)
  const view = rep && def.orientation === 'horizontal'
    ? { columns: [{ key: '__f', label: 'Field' }, ...rep.rows.slice(0, 200).map((_: any, i: number) => ({ key: `r${i}`, label: `#${i + 1}` }))], rows: rep.columns.map((c: any) => ({ __f: c.label, ...Object.fromEntries(rep.rows.slice(0, 200).map((r: any, i: number) => [`r${i}`, cell(c.type, r[c.key])])) })) }
    : rep;

  return (
    <div>
      <PageTitle title={id ? `Custom Report · ${name}` : 'New Custom Report'} extra={<Button onClick={() => navigate('/reports/custom')}>All saved reports</Button>} />
      <Row gutter={12}>
        <Col xs={24} xl={8}>
          <Card size="small" title="Table Creator Template">
            <Space direction="vertical" style={{ width: '100%' }}>
              <Input placeholder="Report name" value={name} onChange={(e) => setName(e.target.value)} />
              <Select value={module} onChange={(m) => { setModule(m); setDef({ fields: [], filters: [], groupBy: null, aggregates: [], orientation: def.orientation }); setRep(undefined); }} style={{ width: '100%' }}
                options={CUSTOM_REPORT_MODULES.map((m) => ({ value: m, label: RESOURCES[m]?.labelPlural ?? m }))} />
              <DatePicker.RangePicker format={DATE_FMT} value={range ? [dayjs(range[0]), dayjs(range[1])] : null} onChange={(r) => setRange(r?.[0] && r[1] ? [r[0].format('YYYY-MM-DD'), r[1].format('YYYY-MM-DD')] : null)} style={{ width: '100%' }} placeholder={['From (optional)', 'To']} />
              <Typography.Text strong>Fields</Typography.Text>
              <Checkbox.Group value={def.fields} onChange={(v) => set({ fields: v as string[] })} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, maxHeight: 220, overflowY: 'auto' }} options={fields.map((f) => ({ value: f.name, label: f.label }))} />
              <Typography.Text strong>Filters</Typography.Text>
              {def.filters.map((f, i) => (
                <Space.Compact key={i} style={{ width: '100%' }}>
                  <Select value={f.field} onChange={(v) => set({ filters: def.filters.map((x, j) => (j === i ? { ...x, field: v } : x)) })} style={{ width: '42%' }} options={fields.map((x) => ({ value: x.name, label: x.label }))} />
                  <Select value={f.op} onChange={(v) => set({ filters: def.filters.map((x, j) => (j === i ? { ...x, op: v } : x)) })} style={{ width: '22%' }} options={OPS} />
                  <Input value={f.value} onChange={(e) => set({ filters: def.filters.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} style={{ width: '28%' }} />
                  <Button icon={<DeleteOutlined />} onClick={() => set({ filters: def.filters.filter((_, j) => j !== i) })} />
                </Space.Compact>
              ))}
              <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => set({ filters: [...def.filters, { field: fields[0]?.name, op: 'eq', value: '' }] })}>Add filter</Button>
              <Typography.Text strong>Group by (optional)</Typography.Text>
              <Select allowClear value={def.groupBy ?? undefined} onChange={(v) => set({ groupBy: v ?? null })} style={{ width: '100%' }} placeholder="No grouping" options={fields.filter((f) => ['select', 'ref', 'text', 'bool', 'date', 'vehicleNo'].includes(f.type)).map((f) => ({ value: f.name, label: f.label }))} />
              {def.groupBy && (
                <>
                  {def.aggregates.map((a, i) => (
                    <Space.Compact key={i} style={{ width: '100%' }}>
                      <Select value={a.fn} onChange={(v) => set({ aggregates: def.aggregates.map((x, j) => (j === i ? { ...x, fn: v } : x)) })} style={{ width: '30%' }} options={['sum', 'avg', 'min', 'max', 'count'].map((x) => ({ value: x, label: x.toUpperCase() }))} />
                      <Select value={a.field} onChange={(v) => set({ aggregates: def.aggregates.map((x, j) => (j === i ? { ...x, field: v } : x)) })} style={{ width: '60%' }} options={numeric.map((x) => ({ value: x.name, label: x.label }))} />
                      <Button icon={<DeleteOutlined />} onClick={() => set({ aggregates: def.aggregates.filter((_, j) => j !== i) })} />
                    </Space.Compact>
                  ))}
                  <Button size="small" type="dashed" icon={<PlusOutlined />} disabled={!numeric.length} onClick={() => set({ aggregates: [...def.aggregates, { field: numeric[0]?.name, fn: 'sum' }] })}>Add total / average</Button>
                </>
              )}
              <Space><Typography.Text>View</Typography.Text><Segmented value={def.orientation ?? 'vertical'} onChange={(v) => set({ orientation: v as any })} options={[{ value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal', icon: <SwapOutlined /> }]} /></Space>
              <Space wrap>
                <Button type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={run} disabled={!def.fields.length && !def.groupBy}>Run</Button>
                {can('custom-reports', 'add') && <Button icon={<SaveOutlined />} onClick={save}>Save</Button>}
                <Button icon={<FileExcelOutlined />} disabled={!rep} onClick={() => exportFile('xlsx')}>Excel</Button>
                <Button icon={<FilePdfOutlined />} disabled={!rep} onClick={() => exportFile('pdf')}>PDF</Button>
              </Space>
            </Space>
          </Card>
        </Col>
        <Col xs={24} xl={16}>
          <Card size="small" title={rep ? `${rep.title} · ${rep.count} record(s)` : 'Result'}>
            {view ? <ReportTable rep={def.orientation === 'horizontal' ? { ...view, totals: undefined } : view} /> : <Empty description="Pick a module and fields, then Run" />}
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(false);
  const q = useQuery({ queryKey: ['notifications-all', unread], queryFn: async () => (await api.get('/notifications', { params: { limit: 200, unread: unread ? '1' : undefined } })).data });
  return (
    <div>
      <PageTitle title="Notifications" extra={<Space><Switch checked={unread} onChange={setUnread} /> Unread only <Button onClick={async () => { await api.post('/notifications/read-all'); q.refetch(); }}>Mark all read</Button></Space>} />
      <Card>
        <Table size="small" rowKey="id" loading={q.isLoading} dataSource={q.data?.rows} pagination={{ pageSize: 50 }}
          onRow={(n: any) => ({ onClick: async () => { if (!n.readAt) await api.post(`/notifications/${n.id}/read`); if (n.link) navigate(n.link); }, style: { cursor: 'pointer', fontWeight: n.readAt ? 400 : 600 } })}
          columns={[
            { title: 'When', dataIndex: 'createdAt', width: 150, render: formatDateTime },
            { title: 'Severity', dataIndex: 'severity', width: 100 },
            { title: 'Alert', dataIndex: 'title' },
            { title: 'Details', dataIndex: 'body' },
            { title: 'Group', dataIndex: 'group', width: 140 },
          ]} />
      </Card>
    </div>
  );
}
