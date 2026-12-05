import { SafetyOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Checkbox, Space, Spin, Table, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { MenuGroup } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

export const UsersList = () => <ListPage resource="users" basePath="/settings/users" />;
export const UserForm = () => <FormWizard resource="users" basePath="/settings/users" />;

export const MasterValuesList = () => <ListPage resource="master-values" basePath="/settings/master-values" />;
export const MasterValueForm = () => <FormWizard resource="master-values" basePath="/settings/master-values" />;

export function RolesList() {
  const navigate = useNavigate();
  return (
    <ListPage
      resource="roles"
      basePath="/settings/roles"
      render={{ name: (r) => <Space>{r.name}{r.isSystem && <Tag>System</Tag>}<Typography.Text type="secondary">{r.userCount} user(s)</Typography.Text></Space> }}
      rowActions={[{ key: 'perm', icon: <SafetyOutlined />, label: 'Permissions', onClick: (r) => navigate(`/settings/roles/${r.id}/permissions`) }]}
    />
  );
}
export const RoleForm = () => <FormWizard resource="roles" basePath="/settings/roles" />;

type Flag = 'canView' | 'canAdd' | 'canEdit' | 'canDelete' | 'canExport' | 'canApprove';
const FLAGS: { key: Flag; label: string }[] = [
  { key: 'canView', label: 'View' },
  { key: 'canAdd', label: 'Add' },
  { key: 'canEdit', label: 'Edit' },
  { key: 'canDelete', label: 'Delete' },
  { key: 'canExport', label: 'Export' },
  { key: 'canApprove', label: 'Approve' },
];
interface PermRow extends Record<Flag, boolean> {
  module: string;
}

/** Permission matrix: module/page × View/Add/Edit/Delete/Export/Approve */
export function RolePermissions() {
  const { id } = useParams();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['perms', id], queryFn: async () => (await api.get(`/roles/${id}/permissions`)).data });
  const [rows, setRows] = useState<PermRow[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => q.data && setRows(q.data.rows), [q.data]);

  const labels = useMemo(() => {
    const m = new Map<string, { group: string; label: string }>();
    (q.data?.menu as MenuGroup[] | undefined)?.forEach((g) => g.children.forEach((c) => m.set(c.key, { group: g.label, label: c.label })));
    return m;
  }, [q.data]);

  const setFlag = (module: string, flag: Flag, v: boolean) =>
    setRows((rs) =>
      rs.map((r) => {
        if (r.module !== module) return r;
        const n = { ...r, [flag]: v };
        if (flag !== 'canView' && v) n.canView = true; // any action implies view
        if (flag === 'canView' && !v) FLAGS.forEach((f) => (n[f.key] = false));
        return n;
      }),
    );
  const setColumn = (flag: Flag, v: boolean) => rows.forEach((r) => setFlag(r.module, flag, v));
  const isAdmin = q.data?.role?.isSystem && q.data?.role?.name === 'Admin';

  return (
    <div>
      <PageTitle title={`Permissions · ${q.data?.role?.name ?? ''}`} />
      {isAdmin && <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Admin always has full access to every module and site." />}
      <Spin spinning={q.isLoading}>
        <Card>
          <Table
            size="small"
            rowKey="module"
            pagination={false}
            dataSource={rows}
            sticky={{ offsetHeader: 56 }}
            scroll={{ x: 700 }}
            columns={[
              { title: 'Module', key: 'g', width: 180, render: (_, r) => <Typography.Text type="secondary">{labels.get(r.module)?.group}</Typography.Text> },
              { title: 'Page', key: 'p', width: 220, render: (_, r) => labels.get(r.module)?.label ?? r.module },
              ...FLAGS.map((f) => ({
                title: (
                  <Space direction="vertical" size={0} style={{ alignItems: 'center' }}>
                    {f.label}
                    <Checkbox disabled={isAdmin} checked={rows.length > 0 && rows.every((r) => r[f.key])} indeterminate={rows.some((r) => r[f.key]) && !rows.every((r) => r[f.key])} onChange={(e) => setColumn(f.key, e.target.checked)} />
                  </Space>
                ),
                key: f.key,
                align: 'center' as const,
                width: 80,
                render: (_: unknown, r: PermRow) => <Checkbox disabled={isAdmin} checked={r[f.key]} onChange={(e) => setFlag(r.module, f.key, e.target.checked)} />,
              })),
            ]}
          />
          <Space style={{ marginTop: 16 }}>
            <Button
              type="primary"
              disabled={isAdmin}
              loading={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await api.put(`/roles/${id}/permissions`, { rows });
                  message.success('Permissions saved — they apply within 30 seconds');
                  qc.invalidateQueries({ queryKey: ['perms', id] });
                } catch (e) {
                  message.error(errMsg(e));
                } finally {
                  setSaving(false);
                }
              }}
            >
              Save permissions
            </Button>
            <Typography.Text type="secondary">Site/branch data scope is set per user (Users → Site scope / Branch scope). "All sites" on the role removes scoping.</Typography.Text>
          </Space>
        </Card>
      </Spin>
    </div>
  );
}
