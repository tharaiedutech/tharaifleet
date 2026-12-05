import 'leaflet/dist/leaflet.css';
import { PhoneOutlined, ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Col, Empty, Input, List, Row, Segmented, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { formatDateTime } from '@tharai/shared';
import { api } from '../api/client';
import { VehicleNo } from '../components/display';
import { FormWizard } from '../components/FormWizard';
import { TileGrid } from '../components/KpiTiles';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

export function GpsDevicesList() {
  const live = useQuery({ queryKey: ['gps-live'], queryFn: async () => (await api.get('/gps/live')).data as any[], refetchInterval: 30_000 });
  const online = live.data?.filter((d) => d.online).length ?? 0;
  return (
    <ListPage
      resource="gps-devices"
      basePath="/gps"
      toolbar={<TileGrid tiles={[{ key: 'on', label: 'Online', value: online, color: 'green' }, { key: 'off', label: 'Offline', value: (live.data?.length ?? 0) - online, color: 'red' }]} />}
      render={{ online: (r) => <Badge status={r.online === 'Online' ? 'success' : 'default'} text={r.online} /> }}
    />
  );
}
export const GpsDeviceForm = () => <FormWizard resource="gps-devices" basePath="/gps" />;

export const GpsVendorsList = () => (
  <ListPage
    resource="gps-vendors"
    basePath="/gps/vendors"
    render={{
      adapterKey: (r) => (
        <Space direction="vertical" size={0}>
          <Tag color={r.adapterKey === 'simulator' ? 'purple' : r.adapterKey === 'generic-json' ? 'blue' : 'default'}>{r.adapterKey ?? 'none'}</Tag>
          {r.feedUrl && <Typography.Text copyable={{ text: `POST ${window.location.origin}${r.feedUrl}  header x-feed-token: ${r.feedToken}` }} style={{ fontSize: 11 }}>Push URL + token</Typography.Text>}
        </Space>
      ),
    }}
  />
);
export const GpsVendorForm = () => <FormWizard resource="gps-vendors" basePath="/gps/vendors" />;

function FitTo({ points, focus }: { points: [number, number][]; focus?: [number, number] }) {
  const map = useMap();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (focus) map.setView(focus, Math.max(map.getZoom(), 14));
  }, [focus?.[0], focus?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!done && points.length) {
      map.fitBounds(points, { padding: [30, 30], maxZoom: 13 });
      setDone(true);
    }
  }, [points, done, map]);
  return null;
}

export function LiveTracking() {
  const [filter, setFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string>();
  const live = useQuery({ queryKey: ['gps-live'], queryFn: async () => (await api.get('/gps/live')).data as any[], refetchInterval: 15_000 });
  const track = useQuery({ queryKey: ['gps-track', sel], enabled: !!sel, refetchInterval: 15_000, queryFn: async () => (await api.get('/gps/track', { params: { vehicleId: sel } })).data });
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (live.data ?? []).filter((d) => (filter === 'all' || (filter === 'online') === d.online) && (!s || `${d.vehicle} ${d.driver ?? ''}`.toLowerCase().includes(s)));
  }, [live.data, filter, q]);
  const withPos = (live.data ?? []).filter((d) => d.lat !== null);
  const selected = live.data?.find((d) => d.vehicleId === sel);
  const online = live.data?.filter((d) => d.online).length ?? 0;
  return (
    <div>
      <PageTitle title="Live Tracking" extra={<Space><Typography.Text type="secondary">Refreshes every 15 s · last {live.dataUpdatedAt ? dayjs(live.dataUpdatedAt).format('HH:mm:ss') : '—'}</Typography.Text><Button icon={<ReloadOutlined />} onClick={() => live.refetch()} /></Space>} />
      <Row gutter={12}>
        <Col xs={24} lg={8} xl={7}>
          <Card size="small" styles={{ body: { padding: 8 } }}>
            <Space direction="vertical" style={{ width: '100%' }}>
              <Segmented block value={filter} onChange={(v) => setFilter(v as any)} options={[{ value: 'all', label: `All ${live.data?.length ?? 0}` }, { value: 'online', label: `Online ${online}` }, { value: 'offline', label: `Offline ${(live.data?.length ?? 0) - online}` }]} />
              <Input.Search allowClear placeholder="Vehicle or driver" value={q} onChange={(e) => setQ(e.target.value)} />
            </Space>
            <List
              style={{ maxHeight: 'calc(100vh - 290px)', overflowY: 'auto', marginTop: 8 }}
              loading={live.isLoading}
              dataSource={rows}
              renderItem={(d: any) => (
                <List.Item onClick={() => setSel(d.vehicleId)} style={{ cursor: 'pointer', background: d.vehicleId === sel ? '#e6f4ff' : undefined, padding: '8px 6px', borderRadius: 6 }}>
                  <div style={{ width: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <VehicleNo value={d.vehicle} />
                      <Badge status={d.online ? 'success' : 'default'} text={d.online ? `${d.speed ?? 0} km/h` : 'Offline'} />
                    </div>
                    <div style={{ fontSize: 12, marginTop: 2 }}>
                      {d.driver ?? <Typography.Text type="secondary">No driver today</Typography.Text>}
                      {d.phone && <a href={`tel:${d.phone}`} style={{ marginLeft: 6 }} onClick={(e) => e.stopPropagation()}><PhoneOutlined /> {d.phone}</a>}
                    </div>
                    <div style={{ fontSize: 11, color: '#8c8c8c' }}>{d.location ?? 'No position yet'} · {d.lastSeenAt ? `updated ${formatDateTime(d.lastSeenAt).slice(11)}` : 'never'}</div>
                  </div>
                </List.Item>
              )}
            />
          </Card>
        </Col>
        <Col xs={24} lg={16} xl={17}>
          <Card size="small" styles={{ body: { padding: 0 } }} title={selected ? <Space><VehicleNo value={selected.vehicle} />{selected.trip && <Tag>{selected.trip.tripNo} · {selected.trip.route}</Tag>}{track.data && <Tag color="blue">{track.data.km} km in last 2 h</Tag>}</Space> : 'All vehicles'} extra={sel && <Button size="small" onClick={() => setSel(undefined)}>Show all</Button>}>
            {withPos.length === 0 && !live.isLoading ? (
              <Empty style={{ padding: 60 }} description="No GPS positions yet. Positions arrive from the vendor feed (or the demo simulator) every 30 seconds." />
            ) : (
              <MapContainer center={[11.1271, 78.6569]} zoom={7} style={{ height: 'calc(100vh - 220px)', minHeight: 420, width: '100%' }}>
                <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <FitTo points={withPos.map((d) => [d.lat, d.lng])} focus={selected?.lat ? [selected.lat, selected.lng] : undefined} />
                {track.data?.points?.length > 1 && <Polyline positions={track.data.points.map((p: number[]) => [p[0], p[1]])} pathOptions={{ color: '#1677ff', weight: 4, opacity: 0.7 }} />}
                {withPos.map((d) => (
                  <CircleMarker key={d.deviceId} center={[d.lat, d.lng]} radius={d.vehicleId === sel ? 11 : 8} eventHandlers={{ click: () => setSel(d.vehicleId) }}
                    pathOptions={{ color: '#fff', weight: 2, fillColor: d.online ? (d.speed ? '#52c41a' : '#faad14') : '#8c8c8c', fillOpacity: 0.95 }}>
                    <Tooltip direction="top" offset={[0, -6]}>
                      <b>{d.vehicle}</b> · {d.online ? `${d.speed ?? 0} km/h` : 'offline'}<br />{d.driver ?? 'No driver'}{d.phone ? ` · ${d.phone}` : ''}<br />{d.location}
                    </Tooltip>
                  </CircleMarker>
                ))}
              </MapContainer>
            )}
          </Card>
          <Space style={{ marginTop: 6 }} size="large">
            <Badge color="#52c41a" text="Moving" /><Badge color="#faad14" text="Stopped (online)" /><Badge color="#8c8c8c" text="Offline" />
          </Space>
        </Col>
      </Row>
    </div>
  );
}
