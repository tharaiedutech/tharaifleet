import { CloudDownloadOutlined, SafetyCertificateOutlined, SyncOutlined } from '@ant-design/icons';
import { Alert, App, Button, Input, Space, Tag, Typography, type FormInstance } from 'antd';
import { useState } from 'react';
import { api, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { DateInput } from '../components/FieldInput';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';

export const DRIVER_DOCS = ['Profile Photo', 'License', 'Aadhaar', 'PVC', 'BGV', 'Medical', 'Badge', 'Bank Passbook', 'Other'];

export function DriversList({ inactive }: { inactive?: boolean }) {
  const { message } = App.useApp();
  const inv = useInvalidate();
  return (
    <ListPage
      resource="drivers"
      basePath="/drivers"
      inactive={inactive}
      docTypes={DRIVER_DOCS}
      attachmentEntity="Driver"
      render={{
        fullName: (r) => (
          <Space size={4}>
            {r.fullName}
            {r.isVerified && <SafetyCertificateOutlined style={{ color: '#52c41a' }} title="Licence verified" />}
            {r.autoRenew && <Tag color="blue" style={{ fontSize: 10, lineHeight: '16px' }}>Auto</Tag>}
          </Space>
        ),
      }}
      rowActions={[
        {
          key: 'verify',
          icon: <SafetyCertificateOutlined />,
          label: 'Verify licence (Sarathi)',
          onClick: async (r) => {
            try {
              const { data } = await api.post(`/drivers/${r.id}/verify`);
              message.success(`Licence status: ${data.status}. Expiry dates refreshed.`);
              inv('drivers');
            } catch (e) {
              message.error(errMsg(e));
            }
          },
        },
        {
          key: 'renew',
          icon: <SyncOutlined />,
          label: 'Toggle Auto Renew',
          onClick: async (r) => {
            try {
              await api.post(`/drivers/${r.id}/auto-renew`, { enabled: !r.autoRenew });
              message.success(`Auto Renew ${r.autoRenew ? 'turned off' : 'turned on'}`);
              inv('drivers');
            } catch (e) {
              message.error(errMsg(e));
            }
          },
        },
      ]}
    />
  );
}

/** "Fetch Driver Details" by License No + DOB (Sarathi adapter, stub for now) */
function FetchDriver({ form }: { form: FormInstance }) {
  const { message } = App.useApp();
  const [licenseNo, setLicenseNo] = useState('');
  const [dob, setDob] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<string>();
  return (
    <div style={{ marginBottom: 16, background: '#f6f9ff', padding: 12, borderRadius: 8 }}>
      <Typography.Text strong>Auto Verify · Fetch Driver Details</Typography.Text>
      <Space wrap style={{ marginTop: 8, display: 'flex' }}>
        <Input placeholder="License No (e.g. TN3720150001234)" value={licenseNo} onChange={(e) => setLicenseNo(e.target.value.toUpperCase())} style={{ width: 260 }} />
        <div style={{ width: 170 }}>
          <DateInput value={dob} onChange={setDob} placeholder="Date of birth" />
        </div>
        <Button
          icon={<CloudDownloadOutlined />}
          loading={busy}
          onClick={async () => {
            if (licenseNo.length < 8 || !dob) return message.warning('Enter licence number and date of birth');
            setBusy(true);
            try {
              const { data } = await api.post('/drivers/fetch-details', { licenseNo, dob });
              const { status, ...det } = data.details;
              form.setFieldsValue({ ...det, dob });
              setProvider(data.provider);
              message.success(`Licence ${status} — details filled, please review`);
            } catch (e) {
              message.error(errMsg(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Fetch Driver Details
        </Button>
      </Space>
      {provider === 'stub' && <Alert style={{ marginTop: 8 }} type="warning" showIcon message="Sample data from the Sarathi stub adapter — connect a real DL provider for live data." />}
    </div>
  );
}

export function DriverForm() {
  return <FormWizard resource="drivers" basePath="/drivers" docTypes={DRIVER_DOCS} attachmentEntity="Driver" stayAfterCreate header={(form, isNew) => isNew && <FetchDriver form={form} />} />;
}

export function SupportStaffList() {
  return <ListPage resource="support-staff" basePath="/drivers/support-staff" />;
}
export function SupportStaffForm() {
  return <FormWizard resource="support-staff" basePath="/drivers/support-staff" />;
}
