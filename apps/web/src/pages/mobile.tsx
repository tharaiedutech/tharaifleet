import { ArrowLeftOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Card, Empty, List, Select, Space, Spin, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ATTENDANCE_CODES, formatVehicleNo, todayIST } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { FormWizard } from '../components/FormWizard';
import { StatusTag, useTripActions } from './trips';

/** Narrow phone frame with a back link */
export function MobileFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ maxWidth: 520, margin: '0 auto', padding: 12, minHeight: '100vh', background: '#f4f7fb' }}>
      <Space style={{ marginBottom: 12 }}>
        <Link to="/m">
          <Button icon={<ArrowLeftOutlined />} />
        </Link>
        <Typography.Title level={5} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
      </Space>
      {children}
    </div>
  );
}

/** Today's trips at my sites: Start / End with odometer */
export function MobileTrips() {
  const q = useQuery({ queryKey: ['m-trips'], queryFn: async () => (await api.get('/trips/planning', { params: { date: todayIST() } })).data as any[] });
  const actions = useTripActions(() => q.refetch());
  return (
    <MobileFrame title="Today's trips">
      {q.isLoading ? (
        <Spin />
      ) : !q.data?.length ? (
        <Card><Empty description="No trips today" /></Card>
      ) : (
        <List
          dataSource={q.data}
          renderItem={(t) => (
            <Card size="small" style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <b>{dayjs(t.scheduledStart).format('HH:mm')} · {t.tripType === 'PICKUP' ? 'Pickup' : 'Drop'}</b>
                <StatusTag s={t.status} />
              </div>
              <div>{t.routeName}</div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {t.vehicleNo ?? 'No vehicle'} · {t.driverName ?? 'No driver'}
              </Typography.Text>
              <Space style={{ marginTop: 8, display: 'flex' }}>
                {t.status === 'SCHEDULED' && <Button size="large" onClick={() => actions.open('start', t)}>Start</Button>}
                {['SCHEDULED', 'STARTED'].includes(t.status) && <Button size="large" type="primary" onClick={() => actions.open('end', t)}>End</Button>}
                {['SCHEDULED', 'STARTED'].includes(t.status) && <Button size="large" danger onClick={() => actions.open('not', t)}>Not operated</Button>}
              </Space>
            </Card>
          )}
        />
      )}
      {actions.ui}
    </MobileFrame>
  );
}

export function MobileFuel() {
  return (
    <MobileFrame title="Fuel entry">
      <FormWizard resource="fuel-entries" basePath="/m" attachmentEntity="FuelEntry" docTypes={['Bill', 'Odometer photo']} />
    </MobileFrame>
  );
}

export function MobileExpense() {
  return (
    <MobileFrame title="Expense entry">
      <FormWizard resource="expenses" basePath="/m" attachmentEntity="Expense" docTypes={['Bill', 'Photo']} />
    </MobileFrame>
  );
}

/** Today's vehicle + driver attendance for my sites, one tap per row */
export function MobileAttendance() {
  const { message } = App.useApp();
  const month = todayIST().slice(0, 7);
  const today = todayIST();
  const veh = useQuery({ queryKey: ['m-att', 'VEHICLE'], queryFn: async () => (await api.get('/attendance/grid', { params: { kind: 'VEHICLE', month } })).data });
  const drv = useQuery({ queryKey: ['m-att', 'DRIVER'], queryFn: async () => (await api.get('/attendance/grid', { params: { kind: 'DRIVER', month } })).data });
  const set = async (kind: 'VEHICLE' | 'DRIVER', id: string, code: string | null) => {
    try {
      await api.put('/attendance/cell', { kind, subjectId: id, date: today, code });
      (kind === 'VEHICLE' ? veh : drv).refetch();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const section = (kind: 'VEHICLE' | 'DRIVER', q: typeof veh) => (
    <Card size="small" title={kind === 'VEHICLE' ? 'Vehicles' : 'Drivers'} style={{ marginBottom: 12 }} loading={q.isLoading}>
      <List
        dataSource={q.data?.rows ?? []}
        renderItem={(r: any) => (
          <List.Item extra={
            <Select
              size="large"
              style={{ width: 150 }}
              placeholder="No entry"
              allowClear
              value={r.cells[today]?.code}
              onChange={(v) => set(kind, r.id, v ?? null)}
              options={ATTENDANCE_CODES[kind].map((c) => ({ value: c.code, label: <Tag color={c.color} style={{ color: c.text ?? '#262626' }}>{c.label}</Tag> }))}
            />
          }>
            <div>
              <b>{kind === 'VEHICLE' ? formatVehicleNo(r.name) : r.name}</b>
              <div style={{ fontSize: 12, color: '#8c8c8c' }}>{r.sub}</div>
            </div>
          </List.Item>
        )}
      />
    </Card>
  );
  return (
    <MobileFrame title={`Attendance · ${today.split('-').reverse().join('-')}`}>
      {section('VEHICLE', veh)}
      {section('DRIVER', drv)}
    </MobileFrame>
  );
}
