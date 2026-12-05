import { AlertOutlined, DownloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, Badge, Button, Card, Col, Empty, List, Progress, Row, Space, Spin, Statistic, Tooltip, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatINR, formatINRCompact, formatIndianNumber } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { DateRangeQuick, quickRange, type DateRange } from '../components/DateRangeQuick';
import { PageTitle } from '../layout/AppShell';
import { PASTEL } from '../theme';

const PIE = ['#1677ff', '#13c2c2', '#fa8c16', '#722ed1', '#eb2f96', '#52c41a', '#faad14', '#2f54eb', '#a0d911'];

function Section({ title, extra, children }: { title: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        {extra}
      </div>
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const [range, setRange] = useState<DateRange>(quickRange('month'));
  const { can } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['dashboard', range.from, range.to],
    queryFn: async () => (await api.get('/dashboard', { params: { from: range.from, to: range.to } })).data,
  });
  const d = q.data;

  const tileExport = (tile: string) => download('/dashboard/export', { tile, from: range.from, to: range.to }, `${tile}.xlsx`).catch((e) => message.error(errMsg(e)));

  const util: { key: string; title: string; x: any; labels: string[]; color: string }[] | undefined = d && [
    { key: 'vehicle', title: 'Vehicle Utilization', x: d.utilization.vehicle, labels: ['Operated', 'Non-Operated'], color: 'blue' },
    { key: 'trip', title: 'Trip Completion', x: d.utilization.trip, labels: ['Completed', 'Pending'], color: 'green' },
    { key: 'driver', title: 'Driver Deployment', x: d.utilization.driver, labels: ['Deployed', 'Not Deployed'], color: 'purple' },
    { key: 'site', title: 'Site Deployment', x: d.utilization.site, labels: ['Operated', 'Non-Operated'], color: 'cyan' },
  ];

  return (
    <div>
      <PageTitle title="Dashboard" extra={<DateRangeQuick value={range} onChange={setRange} />} />
      <Spin spinning={q.isFetching}>
        {!d ? (
          <Card loading={q.isLoading}>{q.isError && <Empty description={errMsg(q.error)} />}</Card>
        ) : (
          <>
            <Section title="Fleet Utilization Overview">
              <Row gutter={[12, 12]}>
                {util!.map((u) => {
                  const p = PASTEL[u.color];
                  return (
                    <Col xs={24} sm={12} xl={6} key={u.key}>
                      <Card size="small" style={{ background: p.bg, borderColor: p.border }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <Typography.Text strong>{u.title}</Typography.Text>
                          {can('dashboard', 'export') && <Button size="small" type="text" icon={<DownloadOutlined />} onClick={() => tileExport(u.key)} title="Download Excel" />}
                        </div>
                        <div style={{ fontSize: 26, fontWeight: 700, color: p.fg }}>{formatIndianNumber(u.x.total)}</div>
                        <Progress percent={u.x.pct} strokeColor={p.fg} size="small" />
                        <Space split="·" style={{ fontSize: 12 }}>
                          <span>
                            {u.labels[0]}: <b>{u.x.operated}</b>
                          </span>
                          <span>
                            {u.labels[1]}: <b>{u.x.nonOperated}</b>
                          </span>
                        </Space>
                      </Card>
                    </Col>
                  );
                })}
              </Row>
            </Section>

            <Section title="Expenses Overview">
              <Row gutter={[12, 12]}>
                {[
                  { k: 'overall', t: 'Overall Expenses', c: 'orange' },
                  { k: 'fuel', t: 'Fuel Expenses', c: 'red' },
                  { k: 'loan', t: 'Loan Expenses (EMI)', c: 'purple' },
                  { k: 'tyre', t: 'Tyre Expenses', c: 'gold' },
                ].map((e) => {
                  const x = d.expenses[e.k];
                  const p = PASTEL[e.c];
                  return (
                    <Col xs={24} sm={12} xl={6} key={e.k}>
                      <Card size="small" style={{ background: p.bg, borderColor: p.border }}>
                        <Typography.Text strong>{e.t}</Typography.Text>
                        <Tooltip title={formatINR(x.total, 2)}>
                          <div style={{ fontSize: 24, fontWeight: 700, color: p.fg }}>{formatINRCompact(x.total)}</div>
                        </Tooltip>
                        <Space split="·" style={{ fontSize: 12 }}>
                          <span style={{ color: '#389e0d' }}>Paid {formatINRCompact(x.paid)}</span>
                          <span style={{ color: '#cf1322' }}>Not Paid {formatINRCompact(x.notPaid)}</span>
                        </Space>
                      </Card>
                    </Col>
                  );
                })}
              </Row>
            </Section>

            <Row gutter={16}>
              <Col xs={24} xl={12}>
                <Section title={`Attendance Overview · ${formatDate(d.attendance.date)}`}>
                  <Row gutter={[12, 12]}>
                    {(['employee', 'supervisor', 'driver'] as const).map((k) => {
                      const a = d.attendance[k];
                      return (
                        <Col xs={24} sm={8} key={k}>
                          <Card size="small">
                            <Typography.Text strong style={{ textTransform: 'capitalize' }}>
                              {k}
                            </Typography.Text>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
                              <Progress type="circle" percent={a.pct} size={56} />
                              <div style={{ fontSize: 12 }}>
                                <div style={{ fontSize: 18, fontWeight: 700 }}>
                                  {a.present}/{a.total}
                                </div>
                                <div style={{ color: '#389e0d' }}>Present {a.present}</div>
                                <div style={{ color: '#cf1322' }}>Absent {a.absent}</div>
                              </div>
                            </div>
                          </Card>
                        </Col>
                      );
                    })}
                  </Row>
                </Section>
              </Col>
              <Col xs={24} xl={12}>
                <Section title="Performance Overview">
                  <Row gutter={[12, 12]}>
                    {(['site', 'vehicle', 'driver'] as const).map((k) => {
                      const p = d.performance[k];
                      return (
                        <Col xs={24} sm={8} key={k}>
                          <Tooltip title={p.rule}>
                            <Card size="small">
                              <Typography.Text strong style={{ textTransform: 'capitalize' }}>
                                {k} Performance
                              </Typography.Text>
                              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
                                {p.good} / {p.total}
                              </div>
                              <Progress percent={p.pct} size="small" status={p.pct < 70 ? 'exception' : 'normal'} />
                            </Card>
                          </Tooltip>
                        </Col>
                      );
                    })}
                  </Row>
                </Section>
              </Col>
            </Row>

            <Section
              title="Alerts Overview"
              extra={
                <Space>
                  <Badge color="red" text={`Critical ${d.alerts.critical}`} />
                  <Badge color="blue" text={`Total ${d.alerts.total}`} />
                </Space>
              }
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
                {d.alerts.tiles.map((t: any) => (
                  <Card key={t.key} size="small" hoverable onClick={() => navigate(t.link)} style={{ borderColor: t.critical ? '#ffccc7' : undefined, background: t.critical ? '#fff1f0' : undefined }}>
                    <Space>
                      <AlertOutlined style={{ color: t.critical ? '#cf1322' : '#8c8c8c' }} />
                      <Typography.Text style={{ fontSize: 12 }}>{t.label}</Typography.Text>
                    </Space>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <Statistic value={t.total} valueStyle={{ fontSize: 22 }} />
                      {t.critical > 0 && <Typography.Text type="danger">{t.critical} critical</Typography.Text>}
                    </div>
                  </Card>
                ))}
              </div>
            </Section>

            <Row gutter={16}>
              <Col xs={24} xl={14}>
                <Section title="Trip Volume Trends (last 7 days)">
                  <Card size="small">
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={d.tripTrend.map((x: any) => ({ ...x, day: formatDate(x.date).slice(0, 5) }))}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="day" />
                        <YAxis allowDecimals={false} />
                        <RTooltip />
                        <Legend />
                        <Bar dataKey="total" name="Total trips" fill="#91caff" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="completed" name="Completed" fill="#1677ff" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </Card>
                </Section>
              </Col>
              <Col xs={24} xl={10}>
                <Section title="Expense Breakdown">
                  <Card size="small">
                    {d.expenseBreakdown.length ? (
                      <ResponsiveContainer width="100%" height={260}>
                        <PieChart>
                          <Pie data={d.expenseBreakdown} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                            {d.expenseBreakdown.map((_: any, i: number) => (
                              <Cell key={i} fill={PIE[i % PIE.length]} />
                            ))}
                          </Pie>
                          <RTooltip formatter={(v: number) => formatINR(v)} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <Empty style={{ height: 228, paddingTop: 60 }} description="No expenses in this period" />
                    )}
                  </Card>
                </Section>
              </Col>
            </Row>

            <Section title="Top 5 by Distance">
              <Row gutter={[12, 12]}>
                {(['sites', 'drivers', 'vehicles'] as const).map((k) => (
                  <Col xs={24} lg={8} key={k}>
                    <Card size="small" title={`Top ${k.charAt(0).toUpperCase() + k.slice(1)}`}>
                      <List
                        size="small"
                        dataSource={d.top[k]}
                        locale={{ emptyText: 'No completed trips' }}
                        renderItem={(x: any, i: number) => (
                          <List.Item extra={<b>{formatIndianNumber(x.km)} km</b>}>
                            <Space>
                              <Badge count={i + 1} color={i === 0 ? '#faad14' : '#1677ff'} />
                              <span>{x.name}</span>
                              <Typography.Text type="secondary">{x.trips} trips</Typography.Text>
                            </Space>
                          </List.Item>
                        )}
                      />
                    </Card>
                  </Col>
                ))}
              </Row>
            </Section>
          </>
        )}
      </Spin>
    </div>
  );
}
