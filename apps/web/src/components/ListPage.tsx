import {
  CloudUploadOutlined, DeleteOutlined, EditOutlined, EyeOutlined, MoreOutlined, PlusOutlined, ReloadOutlined, SettingOutlined, StopOutlined, UndoOutlined,
} from '@ant-design/icons';
import {
  App, Button, Checkbox, DatePicker, Descriptions, Drawer, Dropdown, Form, Input, Modal, Popover, Select, Space, Table, Tabs, Typography, type TableProps,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { formatVehicleNo, RESOURCES, todayIST, type FieldDef, type KpiDef, type ResourceDef } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { useInvalidate, useKpis, useList, useRecord } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { PageTitle } from '../layout/AppShell';
import { Attachments } from './Attachments';
import { BulkUpload } from './BulkUpload';
import { DATE_FMT, renderValue } from './display';
import { ExportButtons } from './ExportButtons';
import { FieldInput, MasterSelect, RefSelect } from './FieldInput';
import { KpiTiles } from './KpiTiles';

export interface RowAction {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  onClick: (row: any) => void;
  hidden?: (row: any) => boolean;
  danger?: boolean;
}

export interface ListPageProps {
  resource: string;
  inactive?: boolean;
  title?: string;
  /** base route for /new and /:id/edit */
  basePath: string;
  render?: Record<string, (row: any) => ReactNode>;
  rowActions?: RowAction[];
  headerExtra?: ReactNode;
  /** extra content above the table (e.g. verification bar) */
  toolbar?: ReactNode;
  /** document types offered in the View drawer's attachment panel */
  docTypes?: string[];
  attachmentEntity?: string;
  /** fixed extra query params */
  baseParams?: Record<string, string>;
  hideAdd?: boolean;
  /** extra buttons shown when rows are selected */
  bulkActions?: (ids: string[], clear: () => void) => ReactNode;
  /** query string appended to the Add link, e.g. "categoryId=..." */
  addQuery?: string;
}

const LIMITS = [25, 50, 100, 200, 500];

/** Visible columns, remembered per list in localStorage ("Table Settings") */
function useColumnSettings(key: string, fields: FieldDef[]) {
  const defaults = fields.filter((f) => !f.listHidden).map((f) => f.name);
  const [cols, setCols] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`tf_cols_${key}`) ?? 'null');
      return Array.isArray(saved) ? saved.filter((c: string) => fields.some((f) => f.name === c)) : defaults;
    } catch {
      return defaults;
    }
  });
  const save = (c: string[]) => {
    setCols(c);
    try {
      localStorage.setItem(`tf_cols_${key}`, JSON.stringify(c));
    } catch {
      /* private mode */
    }
  };
  return { cols, save, reset: () => save(defaults) };
}

export function ListPage(p: ListPageProps) {
  const def = RESOURCES[p.resource] as ResourceDef;
  const navigate = useNavigate();
  const { can } = useAuth();
  const { message, modal } = App.useApp();
  const inv = useInvalidate();
  const [sp, setSp] = useSearchParams();
  const [viewId, setViewId] = useState<string>();
  const [deactivate, setDeactivate] = useState<any>();
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selected, setSelected] = useState<React.Key[]>([]);
  const module = def.module;

  const listFields = def.fields.filter((f) => f.list);
  const { cols, save, reset } = useColumnSettings(p.inactive ? `${p.resource}.inactive` : p.resource, listFields);

  // ── filters live in the URL so KPI tiles / dashboard links can deep-link ──
  const params = useMemo(() => {
    const o: Record<string, string> = { ...(p.baseParams ?? {}) };
    sp.forEach((v, k) => (o[k] = v));
    if (p.inactive) o.inactive = '1';
    o.limit ??= '50';
    o.page ??= '1';
    return o;
  }, [sp, p.inactive, p.baseParams]);
  const setParam = (patch: Record<string, string | undefined | null>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) (v === undefined || v === null || v === '' ? next.delete(k) : next.set(k, v));
    if (!('page' in patch)) next.delete('page');
    setSp(next, { replace: true });
  };

  const list = useList(p.resource, params);
  const kpiParams = useMemo(() => {
    const { page, limit, sort, dir, expiring, days, ...rest } = params;
    return rest;
  }, [params]);
  const kpis = useKpis(p.resource, kpiParams, !!def.kpis?.length);

  const [searchText, setSearchText] = useState(params.search ?? '');
  useEffect(() => setSearchText(params.search ?? ''), [params.search]);
  useEffect(() => {
    const t = setTimeout(() => searchText !== (params.search ?? '') && setParam({ search: searchText }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const pickKpi = (k: KpiDef) => {
    if (k.type === 'expiring') setParam({ expiring: params.expiring === k.field ? undefined : k.field, days: String(k.days ?? 30) });
    else if (k.filter) {
      const [fk, fv] = Object.entries(k.filter)[0];
      setParam({ [fk]: params[fk] === String(fv) ? undefined : String(fv) });
    } else if (def.hasInactive && k.where?.isActive !== undefined) {
      navigate(k.where.isActive ? p.basePath : `${p.basePath}/inactive`);
    }
  };
  const activeKpi = def.kpis?.find((k) => (k.type === 'expiring' && params.expiring === k.field) || (k.filter && Object.entries(k.filter).every(([a, b]) => params[a] === String(b))))?.key;

  const doDelete = (row: any) =>
    modal.confirm({
      title: `Delete this ${def.label.toLowerCase()}?`,
      content: 'It will be removed from all lists. This cannot be undone from the app.',
      okType: 'danger',
      okText: 'Delete',
      onOk: async () => {
        try {
          await api.delete(`/r/${p.resource}/${row.id}`);
          message.success('Deleted');
          inv(p.resource);
        } catch (e) {
          message.error(errMsg(e));
        }
      },
    });

  const activate = async (row: any) => {
    try {
      await api.post(`/r/${p.resource}/${row.id}/activate`);
      message.success(`${def.label} re-activated`);
      inv(p.resource);
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns: TableProps<any>['columns'] = [
    {
      title: 'S.No',
      key: '__sno',
      width: 64,
      fixed: 'left',
      render: (_: unknown, __: unknown, i: number) => (Number(params.page) - 1) * Number(params.limit) + i + 1,
    },
    ...cols
      .map((c) => listFields.find((f) => f.name === c))
      .filter(Boolean)
      .map((f) => ({
        title: f!.label,
        key: f!.name,
        dataIndex: f!.name,
        // sticky headers are sized from body cells — reserve room for the label + sort icon
        width: Math.max(f!.label.length * 8 + 44, f!.type === 'date' ? 118 : f!.type === 'vehicleNo' ? 140 : 90),
        sorter: !f!.virtual && f!.type !== 'multiref',
        sortOrder: params.sort === f!.name ? (params.dir === 'desc' ? ('descend' as const) : ('ascend' as const)) : null,
        ellipsis: f!.type === 'textarea',
        render: (_: unknown, row: any) => (p.render?.[f!.name] ? p.render[f!.name](row) : renderValue(f!, row)),
      })),
    ...(p.inactive && def.hasInactive
      ? [
          { title: 'Inactive Date', key: 'inactiveDate', render: (_: unknown, r: any) => renderValue({ name: 'inactiveDate', label: '', type: 'date' }, r) },
          { title: 'Reason', key: 'inactiveReason', dataIndex: 'inactiveReason', ellipsis: true },
        ]
      : []),
    {
      title: 'Action',
      key: '__action',
      fixed: 'right',
      width: 92,
      render: (_: unknown, row: any) => {
        const items = [
          { key: 'view', icon: <EyeOutlined />, label: 'View', onClick: () => setViewId(row.id) },
          ...(can(module, 'edit') ? [{ key: 'edit', icon: <EditOutlined />, label: 'Edit', onClick: () => navigate(`${p.basePath}/${row.id}/edit`) }] : []),
          ...(p.rowActions ?? []).filter((a) => !a.hidden?.(row)).map((a) => ({ key: a.key, icon: a.icon, label: a.label, danger: a.danger, onClick: () => a.onClick(row) })),
          ...(def.hasInactive && can(module, 'edit')
            ? row.isActive
              ? [{ key: 'deact', icon: <StopOutlined />, label: 'Deactivate', onClick: () => setDeactivate(row) }]
              : [{ key: 'act', icon: <UndoOutlined />, label: 'Re-activate', onClick: () => activate(row) }]
            : []),
          ...(can(module, 'delete') ? [{ type: 'divider' as const }, { key: 'del', icon: <DeleteOutlined />, label: 'Delete', danger: true, onClick: () => doDelete(row) }] : []),
        ];
        return (
          <Space size={0}>
            <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => setViewId(row.id)} title="View" />
            <Dropdown trigger={['click']} menu={{ items: items as any }}>
              <Button type="text" size="small" icon={<MoreOutlined />} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  const title = p.title ?? (p.inactive ? `Inactive ${def.labelPlural}` : def.labelPlural);
  const exportParams = { ...params, cols: cols.join(','), page: undefined, limit: undefined };

  return (
    <div>
      <PageTitle
        title={title}
        extra={
          <>
            {p.headerExtra}
            {can(module, 'export') && <ExportButtons url={`/r/${p.resource}/export`} params={exportParams} name={p.resource} />}
            {def.bulkUpload && !p.inactive && can(module, 'add') && (
              <Button icon={<CloudUploadOutlined />} onClick={() => setBulkOpen(true)}>
                Bulk Upload
              </Button>
            )}
            {!p.inactive && !p.hideAdd && can(module, 'add') && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate(`${p.basePath}/new${p.addQuery ? `?${p.addQuery}` : ''}`)}>
                Add {def.label}
              </Button>
            )}
          </>
        }
      />

      {def.kpis && <KpiTiles defs={def.kpis} values={kpis.data} loading={kpis.isLoading} activeKey={activeKpi} onPick={pickKpi} />}
      {p.toolbar}

      {/* ── Filter bar ── */}
      <div style={{ background: '#fff', padding: 12, borderRadius: 8, marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Input.Search allowClear placeholder={`Search ${def.labelPlural.toLowerCase()}`} value={searchText} onChange={(e) => setSearchText(e.target.value)} style={{ width: 240 }} />
        {def.dateField && (
          <DatePicker.RangePicker
            format={DATE_FMT}
            value={params.from && params.to ? [dayjs(params.from), dayjs(params.to)] : null}
            onChange={(r) => setParam({ from: r?.[0]?.format('YYYY-MM-DD'), to: r?.[1]?.format('YYYY-MM-DD') })}
            placeholder={['Start date', 'End date']}
          />
        )}
        {def.siteField && def.siteField !== 'id' && (
          <RefSelect resource="sites" value={params.siteId} onChange={(v) => setParam({ siteId: v })} placeholder="All sites" style={{ width: 200 }} />
        )}
        {(def.filters ?? []).map((f) => {
          const ctl = { value: params[f.name], onChange: (v: any) => setParam({ [f.name]: v === null || v === undefined ? undefined : String(v) }), style: { width: 170 } };
          if (f.type === 'ref') return <RefSelect key={f.name} resource={f.ref!.resource} placeholder={f.label} {...ctl} />;
          if (f.master) return <MasterSelect key={f.name} group={f.master} placeholder={f.label} {...ctl} />;
          return <Select key={f.name} allowClear placeholder={f.label} options={f.options} {...ctl} />;
        })}
        {params.expiring && (
          <Button size="small" onClick={() => setParam({ expiring: undefined, days: undefined })}>
            Clear expiry filter ✕
          </Button>
        )}
        <div style={{ flex: 1 }} />
        <Select value={Number(params.limit)} onChange={(v) => setParam({ limit: String(v) })} options={LIMITS.map((l) => ({ value: l, label: `${l} / page` }))} style={{ width: 120 }} />
        <Popover
          trigger="click"
          placement="bottomRight"
          title="Table Settings"
          content={
            <div style={{ maxHeight: 360, overflowY: 'auto', width: 230 }}>
              <Checkbox.Group value={cols} onChange={(v) => save(listFields.filter((f) => (v as string[]).includes(f.name)).map((f) => f.name))} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {listFields.map((f) => (
                  <Checkbox key={f.name} value={f.name}>
                    {f.label}
                  </Checkbox>
                ))}
              </Checkbox.Group>
              <Button size="small" type="link" onClick={reset} style={{ paddingLeft: 0, marginTop: 6 }}>
                Reset to default
              </Button>
            </div>
          }
        >
          <Button icon={<SettingOutlined />} title="Table Settings" />
        </Popover>
        <Button icon={<ReloadOutlined />} onClick={() => list.refetch()} title="Refresh" />
      </div>

      <Table
        size="small"
        rowKey="id"
        bordered
        loading={list.isFetching}
        dataSource={list.data?.rows}
        columns={columns}
        sticky={{ offsetHeader: 56 }}
        scroll={{ x: 'max-content' }}
        rowSelection={can(module, 'delete') || (p.bulkActions && can(module, 'edit')) ? { selectedRowKeys: selected, onChange: setSelected, columnWidth: 36 } : undefined}
        onChange={(pg, _f, sorter: any) => {
          const patch: Record<string, string | undefined> = { page: String(pg.current ?? 1) };
          if (pg.pageSize && pg.pageSize !== Number(params.limit)) patch.limit = String(pg.pageSize);
          if (sorter?.columnKey && sorter.order) {
            patch.sort = String(sorter.columnKey);
            patch.dir = sorter.order === 'descend' ? 'desc' : 'asc';
          } else {
            patch.sort = undefined;
            patch.dir = undefined;
          }
          setParam(patch);
        }}
        pagination={{
          current: Number(params.page),
          pageSize: Number(params.limit),
          total: list.data?.total ?? 0,
          showSizeChanger: false,
          showTotal: (t, r) => `${r[0]}–${r[1]} of ${t}`,
        }}
        title={
          selected.length
            ? () => (
                <Space>
                  <Typography.Text>{selected.length} selected</Typography.Text>
                  {p.bulkActions?.(selected as string[], () => setSelected([]))}
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      modal.confirm({
                        title: `Delete ${selected.length} record(s)?`,
                        okType: 'danger',
                        onOk: async () => {
                          const res = await Promise.allSettled(selected.map((id) => api.delete(`/r/${p.resource}/${id}`)));
                          const failed = res.filter((r) => r.status === 'rejected');
                          if (failed.length) message.warning(`${res.length - failed.length} deleted, ${failed.length} failed: ${errMsg((failed[0] as PromiseRejectedResult).reason)}`);
                          else message.success('Deleted');
                          setSelected([]);
                          inv(p.resource);
                        },
                      })
                    }
                  >
                    Delete Selected
                  </Button>
                </Space>
              )
            : undefined
        }
      />

      <DetailDrawer resource={p.resource} id={viewId} onClose={() => setViewId(undefined)} docTypes={p.docTypes} attachmentEntity={p.attachmentEntity} onEdit={can(module, 'edit') ? (id) => navigate(`${p.basePath}/${id}/edit`) : undefined} />
      <DeactivateModal resource={p.resource} row={deactivate} onClose={() => setDeactivate(undefined)} />
      <Drawer open={bulkOpen} onClose={() => setBulkOpen(false)} title={`Bulk Upload ${def.labelPlural}`} width={Math.min(1000, window.innerWidth)} destroyOnClose>
        <BulkUpload resource={p.resource} />
      </Drawer>
    </div>
  );
}

function DeactivateModal({ resource, row, onClose }: { resource: string; row?: any; onClose: () => void }) {
  const def = RESOURCES[resource];
  const { message } = App.useApp();
  const inv = useInvalidate();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (row) form.setFieldsValue({ date: todayIST(), reason: '' });
  }, [row, form]);
  return (
    <Modal
      open={!!row}
      title={`Deactivate ${def.label.toLowerCase()}`}
      okText="Deactivate"
      okButtonProps={{ danger: true, loading: busy }}
      onCancel={onClose}
      onOk={async () => {
        const v = await form.validateFields();
        setBusy(true);
        try {
          await api.post(`/r/${resource}/${row.id}/deactivate`, v);
          message.success(`Moved to Inactive ${def.labelPlural}`);
          inv(resource);
          onClose();
        } catch (e) {
          message.error(errMsg(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Form form={form} layout="vertical">
        <Form.Item name="date" label="Inactive Date" rules={[{ required: true }]}>
          <FieldInput field={{ name: 'date', label: 'Inactive Date', type: 'date' }} />
        </Form.Item>
        <Form.Item name="reason" label="Reason">
          <Input.TextArea rows={2} placeholder="e.g. Sold, Relieved, Contract ended" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Read-only view of a record: fields grouped by wizard step/section + children + attachments */
export function DetailDrawer({ resource, id, onClose, onEdit, docTypes, attachmentEntity }: { resource: string; id?: string; onClose: () => void; onEdit?: (id: string) => void; docTypes?: string[]; attachmentEntity?: string }) {
  const def = RESOURCES[resource];
  const rec = useRecord(resource, id);
  const r = rec.data;
  const steps = def.steps ?? ['Details'];
  const fields = def.fields.filter((f) => f.type !== 'password' && !(f.formHidden && !f.list));
  const tabs = steps.map((s, i) => {
    const inStep = fields.filter((f) => (f.step ?? 0) === i || (i === 0 && f.formHidden));
    const scalar = inStep.filter((f) => f.type !== 'children');
    const children = inStep.filter((f) => f.type === 'children');
    return {
      key: String(i),
      label: s,
      children: r && (
        <>
          <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }} items={scalar.map((f) => ({ key: f.name, label: f.label, children: renderValue(f, r) }))} />
          {children.map((c) => (
            <div key={c.name} style={{ marginTop: 16 }}>
              <Typography.Text strong>{c.label}</Typography.Text>
              <Table
                size="small"
                rowKey={(_, i) => String(i)}
                pagination={false}
                dataSource={r[c.name] ?? []}
                columns={(c.fields ?? []).map((cf) => ({ title: cf.label, key: cf.name, render: (_: unknown, row: any) => renderValue(cf, row) }))}
              />
            </div>
          ))}
        </>
      ),
    };
  });
  if (r && (docTypes || attachmentEntity)) {
    tabs.push({ key: 'docs', label: 'Documents', children: <Attachments entityType={attachmentEntity ?? def.model} entityId={r.id} docTypes={docTypes} readOnly={!onEdit} /> });
  }
  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      width={Math.min(820, window.innerWidth)}
      title={r ? `${def.label}: ${def.titleField === 'regNo' ? formatVehicleNo(r.regNo) : String(r[def.titleField] ?? '')}` : def.label}
      extra={onEdit && id && <Button icon={<EditOutlined />} onClick={() => onEdit(id)}>Edit</Button>}
      loading={rec.isLoading}
    >
      {r && (tabs.length > 1 ? <Tabs items={tabs} /> : tabs[0].children)}
    </Drawer>
  );
}
