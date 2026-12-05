import { CloudDownloadOutlined, SafetyOutlined, SyncOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Input, Segmented, Select, Space, Typography, type FormInstance } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { formatVehicleNo, isValidVehicleNo } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { CalendarPlot, plotRange, type PlotView } from '../components/CalendarPlot';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';

export const VEHICLE_DOCS = ['RC', 'Insurance', 'Road Tax', 'Fitness', 'Permit', 'Pollution (PUC)', 'National Permit', 'Other'];

export function VehiclesList({ inactive }: { inactive?: boolean }) {
  return <ListPage resource="vehicles" basePath="/vehicles" inactive={inactive} docTypes={VEHICLE_DOCS} attachmentEntity="Vehicle" />;
}

/** "Fetch Vehicle Details" — fills step 1/2 from the Vahan adapter (stub for now) */
function FetchVehicle({ form }: { form: FormInstance }) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<string>();
  const fetch = async () => {
    const regNo = form.getFieldValue('regNo');
    if (!regNo || !isValidVehicleNo(regNo)) {
      form.setFields([{ name: 'regNo', errors: ['Enter a valid registration number first, e.g. TN 87 J 4497'] }]);
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.get('/vehicles/fetch-details', { params: { regNo } });
      const det = Object.fromEntries(Object.entries(data.details).filter(([, v]) => v !== undefined && v !== null));
      form.setFieldsValue(det);
      setProvider(data.provider);
      message.success('Vehicle details filled — please review before saving');
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <Space wrap>
        <Button icon={<CloudDownloadOutlined />} loading={busy} onClick={fetch}>
          Fetch Vehicle Details
        </Button>
        <Typography.Text type="secondary">Enter the Registration No, then fetch RC, insurance and permit details.</Typography.Text>
      </Space>
      {provider === 'stub' && <Alert style={{ marginTop: 8 }} type="warning" showIcon message="Sample data from the Vahan stub adapter — connect a real RC provider to fetch live details." />}
    </div>
  );
}

export function VehicleForm() {
  return <FormWizard resource="vehicles" basePath="/vehicles" docTypes={VEHICLE_DOCS} attachmentEntity="Vehicle" stayAfterCreate header={(form, isNew) => isNew && <FetchVehicle form={form} />} />;
}

/** Traffic fines: verification + e-challan sync + list / calendar views */
export function ChallansPage() {
  const { message } = App.useApp();
  const { can } = useAuth();
  const inv = useInvalidate();
  const [by, setBy] = useState<'regNo' | 'chassisNo' | 'engineNo'>('regNo');
  const [value, setValue] = useState('');
  const [verify, setVerify] = useState<any>();
  const [syncing, setSyncing] = useState(false);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [plot, setPlot] = useState<{ view: PlotView; anchor: string }>({ view: 'month', anchor: dayjs().format('YYYY-MM-DD') });
  const range = plotRange(plot.view, plot.anchor);
  const cal = useQuery({
    queryKey: ['challan-cal', range.from, range.to],
    enabled: view === 'calendar',
    queryFn: async () => {
      const { data } = await api.get('/r/challans', { params: { from: range.from, to: range.to, limit: 5000 } });
      const days: Record<string, Record<string, number>> = {};
      for (const c of data.rows) {
        const d = dayjs(c.challanDate).format('YYYY-MM-DD');
        days[d] ??= {};
        days[d][c.status] = (days[d][c.status] ?? 0) + 1;
      }
      return days;
    },
  });

  const toolbar = (
    <Card size="small" style={{ marginBottom: 12 }}>
      <Space wrap>
        <SafetyOutlined />
        <Typography.Text strong>Vehicle verification</Typography.Text>
        <Space.Compact>
          <Select value={by} onChange={setBy} style={{ width: 130 }} options={[{ value: 'regNo', label: 'Vehicle No' }, { value: 'chassisNo', label: 'Chassis No' }, { value: 'engineNo', label: 'Engine No' }]} />
          <Input value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder={by === 'regNo' ? 'TN 87 J 4497' : ''} style={{ width: 190 }} />
          <Button
            type="primary"
            onClick={async () => {
              try {
                setVerify((await api.post('/vehicles/challans/verify', { by, value })).data);
              } catch (e) {
                message.error(errMsg(e));
              }
            }}
          >
            Verify
          </Button>
        </Space.Compact>
        {verify && (
          <Typography.Text type={verify.found ? 'success' : 'danger'}>
            {verify.found ? `✓ Found${verify.ownerName ? ` · Owner: ${verify.ownerName}` : ''}${verify.regNo ? ` · ${formatVehicleNo(verify.regNo)}` : ''}` : 'Not found'}
          </Typography.Text>
        )}
        <div style={{ flex: 1 }} />
        {can('challans', 'add') && (
          <Button
            icon={<SyncOutlined spin={syncing} />}
            loading={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                const { data } = await api.post('/vehicles/challans/sync', {});
                message.success(`Checked ${data.vehiclesChecked} vehicles · ${data.created} new, ${data.updated} updated${data.provider === 'stub' ? ' (stub data)' : ''}`);
                inv('challans');
              } catch (e) {
                message.error(errMsg(e));
              } finally {
                setSyncing(false);
              }
            }}
          >
            Sync Challans
          </Button>
        )}
        <Segmented value={view} onChange={(v) => setView(v as any)} options={[{ label: 'List', value: 'list' }, { label: 'Calendar View', value: 'calendar' }]} />
      </Space>
    </Card>
  );

  if (view === 'calendar')
    return (
      <div>
        <ListPage resource="challans" basePath="/vehicles/challans" toolbar={toolbar} attachmentEntity="TrafficChallan" />
        <Card style={{ marginTop: 12 }}>
          <CalendarPlot
            view={plot.view}
            anchor={plot.anchor}
            onChange={(v, a) => setPlot({ view: v, anchor: a })}
            days={cal.data ?? {}}
            loading={cal.isFetching}
            codes={[
              { code: 'PENDING', label: 'Pending', short: 'Pending', color: '#ffd591' },
              { code: 'PAID', label: 'Paid', short: 'Paid', color: '#b7eb8f' },
              { code: 'IN_COURT', label: 'In Court', short: 'Court', color: '#ffa39e' },
              { code: 'DISPOSED', label: 'Disposed', short: 'Disposed', color: '#d9d9d9' },
            ]}
          />
        </Card>
      </div>
    );
  return <ListPage resource="challans" basePath="/vehicles/challans" toolbar={toolbar} attachmentEntity="TrafficChallan" />;
}

export function ChallanForm() {
  return <FormWizard resource="challans" basePath="/vehicles/challans" attachmentEntity="TrafficChallan" docTypes={['Challan copy', 'Payment receipt']} />;
}
