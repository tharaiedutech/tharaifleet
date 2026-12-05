import { useQuery } from '@tanstack/react-query';
import { Card, Col, Empty, Row, Space, Statistic, Table, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { formatDate, formatINR, formatIndianNumber } from '@tharai/shared';
import { api } from '../api/client';
import { useLookup } from '../api/hooks';
import { DateRangeQuick, quickRange, type DateRange } from '../components/DateRangeQuick';
import { VehicleNo } from '../components/display';
import { RefSelect } from '../components/FieldInput';
import { MapPicker } from '../components/MapPicker';
import { PageTitle } from '../layout/AppShell';

function Tile({ title, t, fmt = (v: number) => formatIndianNumber(v), better = 'up' }: { title: string; t: any; fmt?: (v: number) => string; better?: 'up' | 'down' }) {
  const good = t?.delta === null || t?.delta === undefined ? null : better === 'up' ? t.delta >= 0 : t.delta <= 0;
  return (
    <Card size="small">
      <Statistic title={title} value={t?.value ?? 0} formatter={(v) => fmt(Number(v))} />
      {t?.prev !== undefined && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          prev {fmt(t.prev)}
          {good !== null && (
            <span style={{ color: good ? '#389e0d' : '#cf1322', marginLeft: 6 }}>
              {t.delta >= 0 ? '▲' : '▼'} {Math.abs(t.delta)}%
            </span>
          )}
        </Typography.Text>
      )}
    </Card>
  );
}

export default function SiteDashboard() {
  const sites = useLookup('sites');
  const [siteId, setSiteId] = useState<string>();
  const [range, setRange] = useState<DateRange>(quickRange('month'));
  useEffect(() => {
    if (!siteId && sites.data?.length) setSiteId(sites.data[0].value);
  }, [sites.data, siteId]);
  const q = useQuery({
    queryKey: ['site-dash', siteId, range.from, range.to],
    enabled: !!siteId,
    queryFn: async () => (await api.get('/sites/dashboard', { params: { siteId, from: range.from, to: range.to } })).data,
  });
  const d = q.data;
  return (
    <div>
      <PageTitle title="Site Dashboard" extra={<Space wrap><RefSelect resource="sites" value={siteId} onChange={setSiteId} allowClear={false} style={{ width: 240 }} /><DateRangeQuick value={range} onChange={setRange} /></Space>} />
      {!siteId ? (
        <Card><Empty description="No sites yet" /></Card>
      ) : !d ? (
        <Card loading />
      ) : (
        <>
          <Typography.Text type="secondary">
            {d.site.code} · {d.site.zone ?? 'No zone'} · compared with {formatDate(d.range.prevFrom)} – {formatDate(d.range.prevTo)}
          </Typography.Text>
          <Row gutter={[12, 12]} style={{ margin: '8px 0 12px' }}>
            <Col xs={12} md={6} xl={3}><Tile title="Total Vehicles" t={d.tiles.vehicles} /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Drivers" t={d.tiles.drivers} /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Vehicles Operated" t={d.tiles.vehiclesOperated} /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Trips" t={d.tiles.trips} /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Total KM" t={d.tiles.km} /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Fuel Consumed (L)" t={d.tiles.fuelQty} better="down" /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Fuel Cost" t={d.tiles.fuelCost} fmt={(v) => formatINR(v)} better="down" /></Col>
            <Col xs={12} md={6} xl={3}><Tile title="Mileage (km/L)" t={d.tiles.mileage} fmt={(v) => String(v)} /></Col>
          </Row>
          <Row gutter={[12, 12]}>
            <Col xs={24} xl={17}>
              <Card size="small" title="Vehicles">
                <Table
                  size="small"
                  rowKey="id"
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                  dataSource={d.vehicles}
                  columns={[
                    { title: 'Registration', dataIndex: 'registration', render: (v: string) => <VehicleNo value={v} /> },
                    { title: 'Type', dataIndex: 'type' },
                    { title: 'Brand', dataIndex: 'brand' },
                    { title: 'Model', dataIndex: 'model' },
                    { title: 'Mfg Year', dataIndex: 'mfgYear' },
                    { title: 'Non-Operated Days', dataIndex: 'nonOperatedDays', align: 'right', render: (v: number) => <span style={{ color: v ? '#cf1322' : undefined }}>{v}</span> },
                    { title: 'Operated Days', dataIndex: 'operatedDays', align: 'right' },
                    { title: 'Trip Count', dataIndex: 'trips', align: 'right' },
                    { title: 'Total KM', dataIndex: 'km', align: 'right', render: (v: number) => formatIndianNumber(v) },
                    { title: 'Status', dataIndex: 'status', render: (s: string) => <Tag color={s === 'Active' ? 'success' : 'default'}>{s}</Tag> },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} xl={7}>
              <Card size="small" title="Location">
                <MapPicker lat={d.site.lat} lng={d.site.lng} height={300} />
              </Card>
            </Col>
          </Row>
        </>
      )}
    </div>
  );
}
