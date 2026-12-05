import { AimOutlined } from '@ant-design/icons';
import { Button, Col, Form, Row, Typography, type FormInstance } from 'antd';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { MapPicker } from '../components/MapPicker';

function SiteMap({ form }: { form: FormInstance }) {
  const lat = Form.useWatch('lat', form);
  const lng = Form.useWatch('lng', form);
  const radius = Form.useWatch('geofenceMeters', form);
  return (
    <Row style={{ marginBottom: 16 }}>
      <Col span={24}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <Typography.Text type="secondary">Click the map to drop the site pin. The blue circle is the supervisor check-in geofence.</Typography.Text>
          <Button
            size="small"
            icon={<AimOutlined />}
            onClick={() => navigator.geolocation?.getCurrentPosition((p) => form.setFieldsValue({ lat: Number(p.coords.latitude.toFixed(7)), lng: Number(p.coords.longitude.toFixed(7)) }))}
          >
            Use my location
          </Button>
        </div>
        <MapPicker lat={lat} lng={lng} radius={radius} onPick={(a, b) => form.setFieldsValue({ lat: a, lng: b })} />
      </Col>
    </Row>
  );
}

export const SitesList = () => <ListPage resource="sites" basePath="/sites" />;
export const SiteForm = () => <FormWizard resource="sites" basePath="/sites" stepExtra={{ 0: (form) => <SiteMap form={form} /> }} />;

export const ZonesList = () => <ListPage resource="zones" basePath="/zones" />;
export const ZoneForm = () => <FormWizard resource="zones" basePath="/zones" />;

export const RoutesList = () => <ListPage resource="routes" basePath="/routes" />;
export const RouteForm = () => <FormWizard resource="routes" basePath="/routes" />;

export const BranchesList = ({ inactive }: { inactive?: boolean }) => (
  <ListPage resource="branches" basePath="/branches" inactive={inactive} docTypes={['Rent Agreement', 'Owner ID', 'Other']} attachmentEntity="Branch" />
);
export const BranchForm = () => <FormWizard resource="branches" basePath="/branches" docTypes={['Rent Agreement', 'Owner ID', 'Other']} attachmentEntity="Branch" stayAfterCreate />;

export const ClientsList = () => <ListPage resource="clients" basePath="/clients" />;
export const ClientForm = () => <FormWizard resource="clients" basePath="/clients" />;
