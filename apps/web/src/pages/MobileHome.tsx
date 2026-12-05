import { CheckCircleOutlined, EnvironmentOutlined, LoginOutlined, LogoutOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, List, Result, Space, Typography } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatDateTime, todayIST } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { BrandMark } from '../components/Brand';
import { useAuth } from '../auth/AuthContext';

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Location is not available on this device'));
    navigator.geolocation.getCurrentPosition(res, (e) => rej(new Error(e.code === 1 ? 'Allow location access to check in' : 'Could not get your location')), {
      enableHighAccuracy: true,
      timeout: 15000,
    });
  });
}

/** Supervisor phone view: geo-fenced check-in / check-out (trip/fuel/expense entry arrive with Phases 2–3) */
export default function MobileHome() {
  const { me, logout } = useAuth();
  const { message } = App.useApp();
  const [busy, setBusy] = useState<'in' | 'out' | null>(null);
  const today = useQuery({ queryKey: ['me-today'], queryFn: async () => (await api.get('/attendance/me/today')).data });

  const act = async (kind: 'in' | 'out') => {
    setBusy(kind);
    try {
      const pos = await getPosition();
      const { data } = await api.post(`/attendance/check-${kind}`, { lat: pos.coords.latitude, lng: pos.coords.longitude });
      message.success(`Checked ${kind} at ${data.site} (${data.distanceM} m away)`);
      today.refetch();
    } catch (e: any) {
      message.error(e?.response ? errMsg(e) : e.message);
    } finally {
      setBusy(null);
    }
  };

  if (!me?.user.supervisorId)
    return <Result status="info" title="Supervisor view" subTitle="This page is for supervisor accounts." extra={<Link to="/dashboard">Go to dashboard</Link>} />;

  const t = today.data;
  return (
    <div style={{ maxWidth: 480, margin: '0 auto', padding: 16, minHeight: '100vh', background: '#f4f7fb' }}>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 12 }}>
        <Space>
          <BrandMark size={34} style={{ boxShadow: "0 0 0 1px #e5e7eb" }} />
          <div>
            <Typography.Text strong>Tharai Fleet</Typography.Text>
            <div style={{ fontSize: 12, color: '#8c8c8c' }}>{me.user.name}</div>
          </div>
        </Space>
        <Button size="small" onClick={logout}>
          Log out
        </Button>
      </Space>

      <Card title={`Attendance · ${formatDate(todayIST())}`} style={{ marginBottom: 12 }}>
        {t?.checkInAt ? (
          <Alert
            type="success"
            showIcon
            icon={<CheckCircleOutlined />}
            message={`Checked in ${formatDateTime(t.checkInAt).slice(11)}${t.site?.name ? ' at ' + t.site.name : ''}`}
            description={t.checkOutAt ? `Checked out ${formatDateTime(t.checkOutAt).slice(11)}` : 'Remember to check out at the end of your shift.'}
            style={{ marginBottom: 12 }}
          />
        ) : (
          <Alert type="info" showIcon icon={<EnvironmentOutlined />} message="You must be inside your site's geofence to check in." style={{ marginBottom: 12 }} />
        )}
        <Space direction="vertical" style={{ width: '100%' }}>
          <Button type="primary" size="large" block icon={<LoginOutlined />} disabled={!!t?.checkInAt} loading={busy === 'in'} onClick={() => act('in')}>
            Check in
          </Button>
          <Button size="large" block icon={<LogoutOutlined />} disabled={!t?.checkInAt || !!t?.checkOutAt} loading={busy === 'out'} onClick={() => act('out')}>
            Check out
          </Button>
        </Space>
      </Card>

      <Card title="Quick entry">
        <List
          dataSource={[
            { t: "Today's trips — start / end", to: '/m/trips' },
            { t: 'Fuel entry', to: '/m/fuel' },
            { t: 'Driver & vehicle attendance', to: '/m/attendance' },
            { t: 'Expense entry (with bill photo)', to: '/m/expense' },
          ] as { t: string; to?: string; s?: string }[]}
          renderItem={(i) =>
            i.to ? (
              <List.Item extra={<Link to={i.to}><Button type="primary" ghost>Open</Button></Link>}>
                <Link to={i.to}>{i.t}</Link>
              </List.Item>
            ) : (
              <List.Item extra={<Typography.Text type="secondary">{i.s}</Typography.Text>}>
                <Typography.Text type="secondary">{i.t}</Typography.Text>
              </List.Item>
            )
          }
        />
        <Link to="/dashboard">Open full app →</Link>
      </Card>
    </div>
  );
}
