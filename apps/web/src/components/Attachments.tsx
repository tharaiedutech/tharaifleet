import { DeleteOutlined, FileOutlined, PaperClipOutlined, UploadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, List, Popconfirm, Select, Space, Typography, Upload } from 'antd';
import { useState } from 'react';
import { formatDateTime } from '@tharai/shared';
import { api, errMsg } from '../api/client';

/** Document attachments (jpg/png/pdf) for any record */
export function Attachments({ entityType, entityId, docTypes, readOnly }: { entityType: string; entityId: string; docTypes?: string[]; readOnly?: boolean }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const key = ['attachments', entityType, entityId];
  const [docType, setDocType] = useState<string | undefined>(docTypes?.[0]);
  const q = useQuery({ queryKey: key, queryFn: async () => (await api.get('/attachments', { params: { entityType, entityId } })).data as any[] });

  const upload = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      message.error('File must be under 10 MB');
      return false;
    }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('entityType', entityType);
    fd.append('entityId', entityId);
    if (docType) fd.append('docType', docType);
    try {
      await api.post('/attachments', fd);
      message.success('Uploaded');
      qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      message.error(errMsg(e));
    }
    return false;
  };

  /** fetch with the Authorization header, then show the blob — no token in the URL */
  const open = async (id: string) => {
    const win = window.open('', '_blank'); // open synchronously so popup blockers allow it
    try {
      const res = await api.get(`/attachments/${id}/file`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      if (win) win.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      win?.close();
      message.error(errMsg(e));
    }
  };

  return (
    <div>
      {!readOnly && (
        <Space wrap style={{ marginBottom: 8 }}>
          {docTypes && <Select value={docType} onChange={setDocType} options={docTypes.map((d) => ({ value: d, label: d }))} style={{ width: 160 }} />}
          <Upload accept=".jpg,.jpeg,.png,.pdf,.webp" showUploadList={false} beforeUpload={upload}>
            <Button icon={<UploadOutlined />}>Attach file</Button>
          </Upload>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            JPG, PNG or PDF · max 10 MB
          </Typography.Text>
        </Space>
      )}
      <List
        size="small"
        loading={q.isLoading}
        locale={{ emptyText: 'No documents attached' }}
        dataSource={q.data ?? []}
        renderItem={(a) => (
          <List.Item
            actions={
              readOnly
                ? []
                : [
                    <Popconfirm key="d" title="Remove this file?" onConfirm={() => api.delete(`/attachments/${a.id}`).then(() => qc.invalidateQueries({ queryKey: key }))}>
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                    </Popconfirm>,
                  ]
            }
          >
            <Space>
              {a.mimeType === 'application/pdf' ? <FileOutlined /> : <PaperClipOutlined />}
              <a onClick={() => open(a.id)}>{a.fileName}</a>
              {a.docType && <Typography.Text type="secondary">· {a.docType}</Typography.Text>}
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {formatDateTime(a.createdAt)}
              </Typography.Text>
            </Space>
          </List.Item>
        )}
      />
    </div>
  );
}
