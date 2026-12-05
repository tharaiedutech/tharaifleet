import { CheckOutlined, CloseOutlined, MessageOutlined, PlayCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Card, Col, Descriptions, Drawer, Empty, Input, InputNumber, List, Modal, Row, Space, Statistic, Steps, Switch, Table, Tabs, Tag, Timeline, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { ALERT_GROUPS, formatDateTime, formatINR } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

const STATUS_COLOR: Record<string, string> = { PENDING: 'processing', APPROVED: 'success', REJECTED: 'error' };

// ───────────── Approvals ─────────────

function RequestTable({ rows, loading, onDecide }: { rows?: any[]; loading?: boolean; onDecide?: (r: any, d: 'APPROVED' | 'REJECTED') => void }) {
  const navigate = useNavigate();
  return (
    <Table
      size="small"
      rowKey="id"
      loading={loading}
      dataSource={rows}
      locale={{ emptyText: 'Nothing here' }}
      scroll={{ x: 'max-content' }}
      expandable={{ expandedRowRender: (r: any) => (
        <Timeline style={{ marginTop: 8 }} items={[
          { color: 'blue', children: `Submitted by ${r.submittedBy} · ${formatDateTime(r.createdAt)}` },
          ...r.actions.map((a: any) => ({ color: a.decision === 'APPROVED' ? 'green' : 'red', children: `Step ${a.stepNo}: ${a.decision.toLowerCase()} by ${a.by} · ${formatDateTime(a.at)}${a.comment ? ` — "${a.comment}"` : ''}` })),
        ]} />
      ) }}
      columns={[
        { title: 'Module', dataIndex: 'type' },
        { title: 'Event', dataIndex: 'event', render: (e: string) => e.toLowerCase() },
        { title: 'Details', dataIndex: 'summary' },
        { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: number, r: any) => (r.module === 'TRIP' ? `${v} km` : formatINR(v)) },
        { title: 'Workflow', dataIndex: 'workflow' },
        { title: 'Progress', dataIndex: 'progress' },
        { title: 'Current Step', dataIndex: 'currentStep', render: (v: string, r: any) => (r.status === 'PENDING' ? v : '—') },
        { title: 'Submitted By', dataIndex: 'submittedBy' },
        { title: 'Created', dataIndex: 'createdAt', render: formatDateTime },
        { title: 'Status', dataIndex: 'status', render: (s: string) => <Tag color={STATUS_COLOR[s]}>{s}</Tag> },
        {
          title: 'Action', key: 'a', fixed: 'right', render: (_: any, r: any) => (
            <Space size={4}>
              {onDecide && r.canAct && <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => onDecide(r, 'APPROVED')}>Approve</Button>}
              {onDecide && r.canAct && <Button size="small" danger icon={<CloseOutlined />} onClick={() => onDecide(r, 'REJECTED')}>Reject</Button>}
              <Button size="small" type="link" onClick={() => navigate(r.link)}>Open</Button>
            </Space>
          ),
        },
      ] as any}
    />
  );
}

export function ApprovalsPage() {
  const { message } = App.useApp();
  const { me } = useAuth();
  const inv = useInvalidate();
  const [all, setAll] = useState(false);
  const [decide, setDecide] = useState<{ r: any; d: 'APPROVED' | 'REJECTED' } | null>(null);
  const [comment, setComment] = useState('');
  const pending = useQuery({ queryKey: ['approvals', 'pending', all], queryFn: async () => (await api.get('/approvals/pending', { params: { all: all ? '1' : undefined } })).data as any[] });
  const submitted = useQuery({ queryKey: ['approvals', 'submitted'], queryFn: async () => (await api.get('/approvals/history', { params: { view: 'submitted' } })).data as any[] });
  const responded = useQuery({ queryKey: ['approvals', 'responded'], queryFn: async () => (await api.get('/approvals/history', { params: { view: 'responded' } })).data as any[] });
  const submit = async () => {
    try {
      const { data } = await api.post(`/approvals/${decide!.r.id}/decide`, { decision: decide!.d, comment: comment || undefined });
      message.success(data.status === 'PENDING' ? `Approved — moved to "${data.nextStep}"` : `Request ${data.status.toLowerCase()}`);
      setDecide(null);
      setComment('');
      pending.refetch();
      responded.refetch();
      ['expenses', 'fuel-entries', 'trips', 'advances', 'maintenance-bills'].forEach(inv);
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  return (
    <div>
      <PageTitle title="Approvals" />
      <Tabs items={[
        {
          key: 'p', label: `Pending (${pending.data?.length ?? 0})`,
          children: (
            <Card size="small" extra={me?.user.isAdmin && <Space><Switch size="small" checked={all} onChange={setAll} /> Show all pending</Space>}>
              <RequestTable rows={pending.data} loading={pending.isFetching} onDecide={(r, d) => setDecide({ r, d })} />
            </Card>
          ),
        },
        { key: 's', label: 'Requests I submitted', children: <Card size="small"><RequestTable rows={submitted.data} loading={submitted.isFetching} /></Card> },
        { key: 'r', label: 'Responses I gave', children: <Card size="small"><RequestTable rows={responded.data} loading={responded.isFetching} /></Card> },
      ]} />
      <Modal open={!!decide} onCancel={() => setDecide(null)} onOk={submit} okText={decide?.d === 'APPROVED' ? 'Approve' : 'Reject'} okButtonProps={{ danger: decide?.d === 'REJECTED' }} title={decide && `${decide.d === 'APPROVED' ? 'Approve' : 'Reject'} · ${decide.r.type}`}>
        <Typography.Paragraph>{decide?.r.summary}</Typography.Paragraph>
        <Input.TextArea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={decide?.d === 'REJECTED' ? 'Reason (required)' : 'Comment (optional)'} />
      </Modal>
    </div>
  );
}

export const WorkflowsList = () => <ListPage resource="approval-workflows" basePath="/approvals/workflows" />;
export const WorkflowForm = () => <FormWizard resource="approval-workflows" basePath="/approvals/workflows" />;

// ───────────── Tickets ─────────────

const STAGES = ['REPORTED', 'ASSIGNED', 'INVESTIGATING', 'RESOLVED'];
const PRI_COLOR: Record<string, string> = { LOW: 'default', MEDIUM: 'gold', HIGH: 'orange', CRITICAL: 'red' };

function TicketDrawer({ id, onClose }: { id?: string; onClose: () => void }) {
  const { message } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const [text, setText] = useState('');
  const t = useQuery({ queryKey: ['ticket', id], enabled: !!id, queryFn: async () => (await api.get(`/r/tickets/${id}`)).data });
  const c = useQuery({ queryKey: ['ticket-comments', id], enabled: !!id, queryFn: async () => (await api.get(`/tickets/${id}/comments`)).data as any[] });
  const stage = async (body: any) => {
    try {
      await api.post(`/tickets/${id}/stage`, body);
      t.refetch();
      c.refetch();
      inv('tickets');
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const r = t.data;
  return (
    <Drawer open={!!id} onClose={onClose} width={Math.min(720, window.innerWidth)} title={r && `${r.ticketNo} · ${r.subject}`} loading={t.isLoading}>
      {r && (
        <>
          <Steps size="small" current={STAGES.indexOf(r.workflowStage)} items={STAGES.map((s) => ({ title: s[0] + s.slice(1).toLowerCase() }))} style={{ marginBottom: 16 }}
            onChange={can('tickets', 'edit') && r.status !== 'CLOSED' ? (i) => stage({ stage: STAGES[i] }) : undefined} />
          <Space style={{ marginBottom: 12 }} wrap>
            <Tag color={PRI_COLOR[r.priority]}>{r.priority}</Tag>
            <Tag>{r.status.replace('_', ' ')}</Tag>
            {can('tickets', 'edit') && r.status === 'RESOLVED' && <Button size="small" onClick={() => stage({ close: true })}>Close ticket</Button>}
            {can('tickets', 'edit') && ['RESOLVED', 'CLOSED'].includes(r.status) && <Button size="small" onClick={() => stage({ reopen: true })}>Re-open</Button>}
          </Space>
          <Descriptions size="small" bordered column={1} items={[
            { key: 'c', label: 'Classification', children: `${r.classification === 'SOFTWARE_ISSUE' ? 'Software issue' : 'Fleet operational incident'} · ${r.incidentType ?? ''}` },
            { key: 'v', label: 'Vehicle / Driver', children: `${r.vehicle?.regNo ?? '—'} · ${r.driver?.fullName ?? '—'}` },
            { key: 'w', label: 'When / where', children: `${formatDateTime(r.occurredAt)} · ${r.location ?? ''}` },
            { key: 'd', label: 'Description', children: r.description },
            { key: 'ca', label: 'Cause', children: r.cause },
            { key: 'p', label: 'Responsible', children: r.responsiblePerson },
            { key: 'u', label: 'Reported by', children: `${r.reportedBy} · ${formatDateTime(r.createdAt)}` },
          ]} />
          <Typography.Title level={5} style={{ marginTop: 16 }}>Conversation</Typography.Title>
          <List size="small" dataSource={c.data ?? []} renderItem={(x: any) => (
            <List.Item><List.Item.Meta title={<Space><b>{x.author}</b><Typography.Text type="secondary" style={{ fontSize: 12 }}>{formatDateTime(x.createdAt)}</Typography.Text></Space>} description={x.body} /></List.Item>
          )} />
          <Space.Compact style={{ width: '100%', marginTop: 8 }}>
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment" onPressEnter={async () => { if (!text.trim()) return; await api.post(`/tickets/${id}/comments`, { text }); setText(''); c.refetch(); }} />
            <Button icon={<MessageOutlined />} onClick={async () => { if (!text.trim()) return; await api.post(`/tickets/${id}/comments`, { text }); setText(''); c.refetch(); }}>Send</Button>
          </Space.Compact>
        </>
      )}
    </Drawer>
  );
}

function TicketSummary() {
  const q = useQuery({ queryKey: ['ticket-summary'], queryFn: async () => (await api.get('/tickets/summary/all')).data });
  const d = q.data;
  const COLORS = ['#1677ff', '#52c41a', '#faad14', '#f5222d', '#722ed1', '#13c2c2'];
  if (!d) return <Card loading />;
  return (
    <Row gutter={[12, 12]}>
      <Col xs={8}><Card size="small"><Statistic title="Total tickets" value={d.total} /></Card></Col>
      <Col xs={8}><Card size="small"><Statistic title="Open" value={d.open} valueStyle={{ color: '#fa8c16' }} /></Card></Col>
      <Col xs={8}><Card size="small"><Statistic title="Avg resolution" value={d.avgResolutionHrs ?? '—'} suffix={d.avgResolutionHrs ? 'hrs' : ''} /></Card></Col>
      {[['By issue type', d.byType], ['By priority', d.byPriority], ['By stage', d.byStage]].map(([t, data]: any) => (
        <Col xs={24} md={8} key={t}>
          <Card size="small" title={t}>
            <ResponsiveContainer width="100%" height={200}><PieChart><Pie data={data} dataKey="value" nameKey="name" outerRadius={75} label={(e: any) => e.name}>{data.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><RTooltip /></PieChart></ResponsiveContainer>
          </Card>
        </Col>
      ))}
      <Col span={24}>
        <Card size="small" title="Vehicles with most tickets">
          <ResponsiveContainer width="100%" height={200}><BarChart data={d.byVehicle}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><RTooltip /><Bar dataKey="value" name="Tickets" fill="#1677ff" /></BarChart></ResponsiveContainer>
        </Card>
      </Col>
    </Row>
  );
}

export function TicketsPage() {
  const [open, setOpen] = useState<string>();
  const render = { priority: (r: any) => <Tag color={PRI_COLOR[r.priority]}>{r.priority}</Tag>, status: (r: any) => <Tag>{r.status.replace('_', ' ')}</Tag> };
  const actions = [{ key: 'o', icon: <MessageOutlined />, label: 'Open (stage, comments)', onClick: (r: any) => setOpen(r.id) }];
  return (
    <>
      <Tabs destroyInactiveTabPane items={[
        { key: 'c', label: 'Complaints', children: <ListPage resource="tickets" basePath="/tickets" title="Complaints" baseParams={{ 'f.category': 'COMPLAINT' }} attachmentEntity="Ticket" docTypes={['Photo', 'Screenshot', 'Other']} render={render} rowActions={actions} /> },
        { key: 't', label: 'Technical Issues', children: <ListPage resource="tickets" basePath="/tickets" title="Technical Issues" baseParams={{ 'f.category': 'TECHNICAL' }} attachmentEntity="Ticket" docTypes={['Photo', 'Screenshot', 'Other']} render={render} rowActions={actions} /> },
        { key: 's', label: 'Management Summary', children: <TicketSummary /> },
      ]} />
      <TicketDrawer id={open} onClose={() => setOpen(undefined)} />
    </>
  );
}
export const TicketForm = () => <FormWizard resource="tickets" basePath="/tickets" attachmentEntity="Ticket" docTypes={['Photo', 'Screenshot', 'Other']} stayAfterCreate />;

// ───────────── Alert settings ─────────────

export function AlertSettings() {
  const { message } = App.useApp();
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['alert-rules'], queryFn: async () => (await api.get('/r/alert-rules', { params: { limit: 100 } })).data.rows as any[] });
  const del = useQuery({ queryKey: ['alert-deliveries'], queryFn: async () => (await api.get('/alerts/deliveries')).data as any[] });
  const [edits, setEdits] = useState<Record<string, any>>({});
  const [running, setRunning] = useState(false);
  const edit = (r: any, k: string, v: any) => setEdits((e) => ({ ...e, [r.id]: { ...e[r.id], [k]: v } }));
  const val = (r: any, k: string) => (edits[r.id]?.[k] !== undefined ? edits[r.id][k] : r[k]);
  const save = async (r: any) => {
    try {
      await api.patch(`/r/alert-rules/${r.id}`, edits[r.id]);
      message.success('Saved');
      setEdits(({ [r.id]: _, ...rest }) => rest);
      q.refetch();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const editable = can('alerts', 'edit');
  return (
    <div>
      <PageTitle title="Alert Settings" extra={editable && (
        <Button type="primary" icon={<PlayCircleOutlined />} loading={running} onClick={async () => {
          setRunning(true);
          try {
            const { data } = await api.post('/alerts/run');
            message.success(`${data.notifications} new notification(s), ${data.deliveries} message(s) sent`);
            del.refetch();
          } catch (e) {
            message.error(errMsg(e));
          } finally {
            setRunning(false);
          }
        }}>Run alerts now</Button>
      )} />
      <Typography.Paragraph type="secondary">
        Alerts run automatically every day after 07:00 IST. In-app notifications go to Admin and Manager users; SMS / WhatsApp / Email send one daily digest per alert to the numbers and emails below.
        The SMS, WhatsApp and Email providers are stubs that write to the server log until a gateway is connected (see docs/INTEGRATIONS.md).
      </Typography.Paragraph>
      <Row gutter={[12, 12]}>
        {ALERT_GROUPS.map((g) => {
          const rules = (q.data ?? []).filter((r) => r.group === g.value);
          if (!rules.length) return null;
          return (
            <Col xs={24} xl={12} key={g.value}>
              <Card size="small" title={g.label}>
                {rules.map((r) => (
                  <div key={r.id} style={{ borderBottom: '1px solid #f5f5f5', paddingBottom: 10, marginBottom: 10 }}>
                    <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                      <Space><Switch size="small" disabled={!editable} checked={val(r, 'isEnabled')} onChange={(v) => edit(r, 'isEnabled', v)} /><b>{r.name}</b></Space>
                      {edits[r.id] && <Button size="small" type="primary" icon={<SaveOutlined />} onClick={() => save(r)}>Save</Button>}
                    </Space>
                    <Space wrap style={{ marginTop: 8 }}>
                      <span>Days before <InputNumber size="small" min={0} max={365} disabled={!editable} value={val(r, 'daysBefore')} onChange={(v) => edit(r, 'daysBefore', v)} style={{ width: 64 }} /></span>
                      <span>Repeat every <InputNumber size="small" min={1} max={365} disabled={!editable} value={val(r, 'repeatEveryDays')} onChange={(v) => edit(r, 'repeatEveryDays', v)} style={{ width: 64 }} /> days</span>
                      {r.group === 'VEHICLE_AGE' && <span>Age ≥ <InputNumber size="small" min={1} max={40} disabled={!editable} value={val(r, 'ageThresholdYears')} onChange={(v) => edit(r, 'ageThresholdYears', v)} style={{ width: 60 }} /> years</span>}
                      <span>SMS <Switch size="small" disabled={!editable} checked={val(r, 'sendSms')} onChange={(v) => edit(r, 'sendSms', v)} /></span>
                      <span>WhatsApp <Switch size="small" disabled={!editable} checked={val(r, 'sendWhatsapp')} onChange={(v) => edit(r, 'sendWhatsapp', v)} /></span>
                      <span>Email <Switch size="small" disabled={!editable} checked={val(r, 'sendEmail')} onChange={(v) => edit(r, 'sendEmail', v)} /></span>
                    </Space>
                    {(val(r, 'sendSms') || val(r, 'sendWhatsapp') || val(r, 'sendEmail')) && (
                      <Row gutter={8} style={{ marginTop: 6 }}>
                        <Col span={12}><Input size="small" disabled={!editable} addonBefore="Phones" value={val(r, 'phones') ?? ''} onChange={(e) => edit(r, 'phones', e.target.value)} placeholder="98420 00001, 98420 00002" /></Col>
                        <Col span={12}><Input size="small" disabled={!editable} addonBefore="Emails" value={val(r, 'emails') ?? ''} onChange={(e) => edit(r, 'emails', e.target.value)} placeholder="ops@example.com" /></Col>
                      </Row>
                    )}
                  </div>
                ))}
              </Card>
            </Col>
          );
        })}
      </Row>
      <Card size="small" title="Message outbox (SMS / WhatsApp / Email)" style={{ marginTop: 12 }}>
        <Table size="small" rowKey="id" loading={del.isLoading} dataSource={del.data} pagination={{ pageSize: 20 }} locale={{ emptyText: <Empty description="No messages sent yet" /> }} columns={[
          { title: 'When', dataIndex: 'createdAt', render: formatDateTime }, { title: 'Channel', dataIndex: 'channel' }, { title: 'To', dataIndex: 'recipient' },
          { title: 'Alert', key: 'a', render: (_: any, r: any) => r.notification?.title }, { title: 'Provider', dataIndex: 'provider' },
          { title: 'Status', dataIndex: 'status', render: (s: string, r: any) => <Tag color={s === 'SENT' ? 'success' : s === 'FAILED' ? 'error' : 'default'} title={r.error}>{s}</Tag> },
        ]} />
      </Card>
    </div>
  );
}
