import { FileExcelOutlined, FilePdfOutlined } from '@ant-design/icons';
import { App, Button, Space } from 'antd';
import { useState } from 'react';
import { download, errMsg } from '../api/client';

/** Excel / PDF export of the current filtered list (server renders the file) */
export function ExportButtons({ url, params, name }: { url: string; params: Record<string, unknown>; name: string }) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (format: 'xlsx' | 'pdf') => {
    setBusy(format);
    try {
      await download(url, { ...params, format }, `${name}.${format}`);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Space.Compact>
      <Button icon={<FileExcelOutlined style={{ color: '#389e0d' }} />} loading={busy === 'xlsx'} onClick={() => run('xlsx')}>
        Excel
      </Button>
      <Button icon={<FilePdfOutlined style={{ color: '#cf1322' }} />} loading={busy === 'pdf'} onClick={() => run('pdf')}>
        PDF
      </Button>
    </Space.Compact>
  );
}
