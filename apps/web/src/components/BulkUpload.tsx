import { CheckCircleTwoTone, CloseCircleTwoTone, DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { Alert, App, Button, Space, Steps, Table, Tag, Typography, Upload } from 'antd';
import { useState } from 'react';
import { importableFields, RESOURCES } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useInvalidate } from '../api/hooks';

interface PreviewRow {
  rowNo: number;
  data: Record<string, any>;
  errors: Record<string, string>;
}

/** Template download → upload → validation preview → save valid rows */
export function BulkUpload({ resource, onDone }: { resource: string; onDone?: () => void }) {
  const def = RESOURCES[resource];
  const { message } = App.useApp();
  const inv = useInvalidate();
  const [step, setStep] = useState(0);
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; valid: number; invalid: number } | null>(null);
  const [result, setResult] = useState<{ created: number; failed: number; results: { rowNo: number; ok: boolean; error?: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = importableFields(def);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post(`/r/${resource}/import/preview`, fd);
      setPreview(data);
      setResult(null);
      setStep(1);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
    return false;
  };

  const commit = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const rows = preview.rows.filter((r) => !Object.keys(r.errors).length).map((r) => ({ rowNo: r.rowNo, data: r.data }));
      const { data } = await api.post(`/r/${resource}/import/commit`, { rows });
      setResult(data);
      setStep(2);
      inv(resource);
      if (data.created) message.success(`${data.created} ${def.labelPlural.toLowerCase()} added`);
      onDone?.();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Steps size="small" current={step} style={{ marginBottom: 16 }} items={[{ title: 'Template & upload' }, { title: 'Check rows' }, { title: 'Saved' }]} />
      {step === 0 && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message="How bulk upload works"
            description={`Download the Excel template, fill one ${def.label.toLowerCase()} per row (columns with * are mandatory, dates as DD-MM-YYYY), then upload it here. Nothing is saved until you confirm the preview.`}
          />
          <Button icon={<DownloadOutlined />} onClick={() => download(`/r/${resource}/import/template`, {}, `${resource}-template.xlsx`).catch((e) => message.error(errMsg(e)))}>
            Download Excel template
          </Button>
          <Upload.Dragger accept=".xlsx" showUploadList={false} beforeUpload={upload} disabled={busy}>
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p>Click or drop the filled .xlsx file here</p>
          </Upload.Dragger>
        </Space>
      )}
      {step === 1 && preview && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Space wrap>
            <Tag color="success">{preview.valid} ready</Tag>
            <Tag color={preview.invalid ? 'error' : 'default'}>{preview.invalid} with errors (will be skipped)</Tag>
          </Space>
          <Table
            size="small"
            rowKey="rowNo"
            dataSource={preview.rows}
            scroll={{ x: 'max-content', y: 360 }}
            pagination={{ pageSize: 50, size: 'small' }}
            columns={[
              { title: 'Row', dataIndex: 'rowNo', width: 60, fixed: 'left' },
              {
                title: 'Status',
                width: 260,
                fixed: 'left',
                render: (_, r) =>
                  Object.keys(r.errors).length ? (
                    <Typography.Text type="danger" style={{ fontSize: 12 }}>
                      <CloseCircleTwoTone twoToneColor="#ff4d4f" /> {Object.values(r.errors).join('; ')}
                    </Typography.Text>
                  ) : (
                    <span>
                      <CheckCircleTwoTone twoToneColor="#52c41a" /> OK
                    </span>
                  ),
              },
              ...fields.slice(0, 12).map((f) => ({ title: f.label, dataIndex: ['data', f.name], render: (v: any) => (typeof v === 'boolean' ? (v ? 'Y' : 'N') : String(v ?? '')) })),
            ]}
          />
          <Space>
            <Button onClick={() => setStep(0)}>Upload another file</Button>
            <Button type="primary" disabled={!preview.valid} loading={busy} onClick={commit}>
              Save {preview.valid} row(s)
            </Button>
          </Space>
        </Space>
      )}
      {step === 2 && result && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Alert type={result.failed ? 'warning' : 'success'} showIcon message={`${result.created} saved, ${result.failed} failed`} />
          {result.failed > 0 && (
            <Table size="small" rowKey="rowNo" pagination={false} dataSource={result.results.filter((r) => !r.ok)} columns={[{ title: 'Row', dataIndex: 'rowNo', width: 70 }, { title: 'Error', dataIndex: 'error' }]} />
          )}
          <Button onClick={() => setStep(0)}>Upload more</Button>
        </Space>
      )}
    </div>
  );
}
