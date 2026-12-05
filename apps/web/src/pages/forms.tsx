import { AimOutlined, CameraOutlined, CheckSquareOutlined, DeleteOutlined, EditOutlined, FieldNumberOutlined, CalendarOutlined, HolderOutlined, SelectOutlined, FontSizeOutlined, SignatureOutlined, TableOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Checkbox, Col, DatePicker, Empty, Form, Input, InputNumber, Row, Select, Space, Switch, Table, Tag, Typography, Upload } from 'antd';
import dayjs from 'dayjs';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FORM_EVENTS, formatDateTime } from '@tharai/shared';
import { api, errMsg } from '../api/client';
import { DATE_FMT } from '../components/display';
import { RefSelect } from '../components/FieldInput';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';

export interface FormFieldDef {
  key?: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'photo' | 'signature' | 'gps';
  required?: boolean;
  options?: string[] | string;
}

const PALETTE: { type: FormFieldDef['type']; label: string; icon: React.ReactNode }[] = [
  { type: 'text', label: 'Text', icon: <FontSizeOutlined /> },
  { type: 'number', label: 'Number', icon: <FieldNumberOutlined /> },
  { type: 'date', label: 'Date', icon: <CalendarOutlined /> },
  { type: 'select', label: 'Select', icon: <SelectOutlined /> },
  { type: 'checkbox', label: 'Checkbox', icon: <CheckSquareOutlined /> },
  { type: 'photo', label: 'Photo', icon: <CameraOutlined /> },
  { type: 'signature', label: 'Signature', icon: <SignatureOutlined /> },
  { type: 'gps', label: 'GPS location', icon: <AimOutlined /> },
];
const optList = (o?: string[] | string) => (Array.isArray(o) ? o : String(o ?? '').split(',').map((x) => x.trim()).filter(Boolean));

// ───────────── Signature pad ─────────────

function SignaturePad({ onChange }: { onChange: (blob: Blob | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  return (
    <div>
      <canvas
        ref={ref}
        width={300}
        height={120}
        style={{ border: '1px dashed #bfbfbf', borderRadius: 6, touchAction: 'none', background: '#fff', maxWidth: '100%' }}
        onPointerDown={(e) => {
          drawing.current = true;
          const c = ref.current!.getContext('2d')!;
          const [x, y] = pos(e);
          c.beginPath();
          c.moveTo(x, y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const c = ref.current!.getContext('2d')!;
          const [x, y] = pos(e);
          c.lineWidth = 2;
          c.lineCap = 'round';
          c.lineTo(x, y);
          c.stroke();
        }}
        onPointerUp={() => {
          drawing.current = false;
          ref.current!.toBlob((b) => onChange(b), 'image/png');
        }}
      />
      <div><Button size="small" type="link" onClick={() => { ref.current!.getContext('2d')!.clearRect(0, 0, 300, 120); onChange(null); }}>Clear</Button></div>
    </div>
  );
}

// ───────────── Dynamic form (phone & desktop) ─────────────

export interface DynamicFormHandle {
  /** validate; returns values (photos/signatures uploaded as attachments of the entity) or throws */
  collect: (entityType: string, entityId: string) => Promise<{ values: Record<string, any>; lat?: number; lng?: number }>;
}

export const DynamicForm = forwardRef<DynamicFormHandle, { fields: FormFieldDef[] }>(function DynamicForm({ fields }, ref) {
  const [form] = Form.useForm();
  const [files, setFiles] = useState<Record<string, Blob | null>>({});
  useImperativeHandle(ref, () => ({
    async collect(entityType, entityId) {
      const v = await form.validateFields();
      for (const f of fields) if (['photo', 'signature'].includes(f.type) && f.required && !files[f.key!]) throw new Error(`${f.label} is required`);
      const values: Record<string, any> = {};
      let lat: number | undefined, lng: number | undefined;
      for (const f of fields) {
        const k = f.key!;
        if (f.type === 'photo' || f.type === 'signature') {
          const blob = files[k];
          if (blob) {
            const fd = new FormData();
            fd.append('file', blob, f.type === 'signature' ? `${k}.png` : (blob as File).name ?? `${k}.jpg`);
            fd.append('entityType', entityType);
            fd.append('entityId', entityId);
            fd.append('docType', f.label);
            values[k] = (await api.post('/attachments', fd)).data.id;
          } else values[k] = null;
        } else if (f.type === 'date') values[k] = v[k] ? dayjs(v[k]).format('YYYY-MM-DD') : null;
        else if (f.type === 'gps') {
          values[k] = v[k] ?? null;
          if (v[k]) [lat, lng] = v[k].split(',').map(Number);
        } else values[k] = v[k] ?? (f.type === 'checkbox' ? false : null);
      }
      return { values, lat, lng };
    },
  }));
  return (
    <Form form={form} layout="vertical">
      {fields.map((f) => (
        <Form.Item key={f.key} name={f.key} label={f.label} valuePropName={f.type === 'checkbox' ? 'checked' : 'value'}
          rules={f.required && !['photo', 'signature'].includes(f.type) ? [{ required: true, message: `${f.label} is required`, ...(f.type === 'checkbox' ? { validator: (_: any, v: any) => (v ? Promise.resolve() : Promise.reject(new Error(`${f.label} must be ticked`))) } : {}) }] : []}>
          {f.type === 'text' ? <Input /> : f.type === 'number' ? <InputNumber style={{ width: '100%' }} inputMode="decimal" /> : f.type === 'date' ? <DatePicker format={DATE_FMT} style={{ width: '100%' }} />
            : f.type === 'select' ? <Select options={optList(f.options).map((o) => ({ value: o, label: o }))} /> : f.type === 'checkbox' ? <Checkbox>Yes</Checkbox>
            : f.type === 'photo' ? (
              <Upload accept="image/*" capture="environment" maxCount={1} beforeUpload={(file) => { setFiles((x) => ({ ...x, [f.key!]: file })); return false; }} onRemove={() => setFiles((x) => ({ ...x, [f.key!]: null }))}>
                <Button icon={<CameraOutlined />}>Take / choose photo</Button>
              </Upload>
            ) : f.type === 'signature' ? <SignaturePad onChange={(b) => setFiles((x) => ({ ...x, [f.key!]: b }))} />
            : <GpsInput />}
        </Form.Item>
      ))}
    </Form>
  );
});

function GpsInput({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Space>
      <Button icon={<AimOutlined />} loading={busy} onClick={() => { setBusy(true); navigator.geolocation?.getCurrentPosition((p) => { onChange?.(`${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`); setBusy(false); }, () => setBusy(false), { enableHighAccuracy: true, timeout: 15000 }); }}>Capture location</Button>
      {value && <Tag color="blue">{value}</Tag>}
    </Space>
  );
}

// ───────────── List + builder ─────────────

export function FormTemplatesList() {
  const navigate = useNavigate();
  return <ListPage resource="form-templates" basePath="/settings/forms" render={{ isActive: (r) => <Tag color={r.isActive ? 'success' : 'default'}>{r.isActive ? 'Active' : 'Inactive'}</Tag> }} rowActions={[{ key: 's', icon: <TableOutlined />, label: 'Submissions', onClick: (r) => navigate(`/settings/forms/${r.id}/submissions`) }]} />;
}

export function FormBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [name, setName] = useState('');
  const [event, setEvent] = useState('TRIP_START');
  const [siteIds, setSiteIds] = useState<string[]>([]);
  const [isActive, setActive] = useState(true);
  const [fields, setFields] = useState<FormFieldDef[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<{ kind: 'palette'; type: FormFieldDef['type'] } | { kind: 'field'; index: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.get(`/r/form-templates/${id}`).then(({ data }) => {
      setName(data.name);
      setEvent(data.event);
      setSiteIds(data.siteIds ?? []);
      setActive(data.isActive);
      setFields((data.fields ?? []).map((f: any) => ({ ...f, options: optList(f.options).join(', ') })));
    });
  }, [id]);

  const drop = (at: number) => {
    if (!dragFrom) return;
    const list = [...fields];
    if (dragFrom.kind === 'palette') {
      list.splice(at, 0, { label: PALETTE.find((p) => p.type === dragFrom.type)!.label, type: dragFrom.type, required: false, options: dragFrom.type === 'select' ? 'Option 1, Option 2' : undefined });
      setSel(at);
    } else {
      const [m] = list.splice(dragFrom.index, 1);
      list.splice(at > dragFrom.index ? at - 1 : at, 0, m);
      setSel(at > dragFrom.index ? at - 1 : at);
    }
    setFields(list);
    setDragFrom(null);
    setOver(null);
  };
  const upd = (i: number, p: Partial<FormFieldDef>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const save = async () => {
    if (!name.trim()) return message.warning('Give the form a name');
    if (!fields.length) return message.warning('Drag at least one field onto the form');
    setBusy(true);
    try {
      const body = { name, event, siteIds, isActive, fields: fields.map((f) => ({ label: f.label, type: f.type, required: !!f.required, options: f.type === 'select' ? String(f.options ?? '') : undefined })) };
      if (id) await api.patch(`/r/form-templates/${id}`, body);
      else await api.post('/r/form-templates', body);
      message.success('Form saved');
      navigate('/settings/forms');
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const s = sel !== null ? fields[sel] : null;
  return (
    <div>
      <PageTitle title={id ? `Edit form · ${name}` : 'New form'} extra={<Space><Button onClick={() => navigate('/settings/forms')}>Cancel</Button><Button type="primary" loading={busy} onClick={save}>Save form</Button></Space>} />
      <Card size="small" style={{ marginBottom: 12 }}>
        <Row gutter={12}>
          <Col xs={24} md={8}><Input addonBefore="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pre-trip checklist" /></Col>
          <Col xs={24} md={6}><Select value={event} onChange={setEvent} options={FORM_EVENTS} style={{ width: '100%' }} /></Col>
          <Col xs={24} md={7}><RefSelect resource="sites" multiple value={siteIds} onChange={setSiteIds} placeholder="All sites" /></Col>
          <Col xs={24} md={3}><Space><Switch checked={isActive} onChange={setActive} /> Active</Space></Col>
        </Row>
      </Card>
      <Row gutter={12}>
        <Col xs={24} md={5}>
          <Card size="small" title="Drag a field">
            <Space direction="vertical" style={{ width: '100%' }}>
              {PALETTE.map((p) => (
                <div key={p.type} draggable onDragStart={() => setDragFrom({ kind: 'palette', type: p.type })} onDragEnd={() => { setDragFrom(null); setOver(null); }}
                  onClick={() => { setFields((f) => [...f, { label: p.label, type: p.type, required: false, options: p.type === 'select' ? 'Option 1, Option 2' : undefined }]); setSel(fields.length); }}
                  style={{ padding: '6px 10px', border: '1px solid #d9d9d9', borderRadius: 6, cursor: 'grab', background: '#fafafa' }}>
                  <Space>{p.icon}{p.label}</Space>
                </div>
              ))}
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>Drag onto the form (or click to append). Drag fields on the form to reorder.</Typography.Text>
            </Space>
          </Card>
        </Col>
        <Col xs={24} md={11}>
          <Card size="small" title="Form">
            <div onDragOver={(e) => { e.preventDefault(); if (!fields.length) setOver(0); }} onDrop={(e) => { e.preventDefault(); drop(over ?? fields.length); }} style={{ minHeight: 280 }}>
              {!fields.length && <Empty description="Drop fields here" style={{ padding: 40, border: over === 0 ? '2px dashed #1677ff' : '2px dashed #f0f0f0', borderRadius: 8 }} />}
              {fields.map((f, i) => (
                <div key={i}>
                  <div style={{ height: over === i && dragFrom ? 6 : 0, background: '#1677ff', borderRadius: 3, transition: 'height .1s' }} />
                  <div draggable onDragStart={() => setDragFrom({ kind: 'field', index: i })} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setOver(e.clientY < r.top + r.height / 2 ? i : i + 1); }}
                    onClick={() => setSel(i)}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, marginBottom: 6, borderRadius: 6, border: `1px solid ${sel === i ? '#1677ff' : '#f0f0f0'}`, background: sel === i ? '#f0f7ff' : '#fff', cursor: 'pointer' }}>
                    <HolderOutlined style={{ cursor: 'grab', color: '#8c8c8c' }} />
                    <span style={{ flex: 1 }}>{PALETTE.find((p) => p.type === f.type)?.icon} {f.label}{f.required && <span style={{ color: '#ff4d4f' }}> *</span>}</span>
                    <Tag>{f.type}</Tag>
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={(e) => { e.stopPropagation(); setFields((fs) => fs.filter((_, j) => j !== i)); setSel(null); }} />
                  </div>
                </div>
              ))}
              {over === fields.length && dragFrom && fields.length > 0 && <div style={{ height: 6, background: '#1677ff', borderRadius: 3 }} />}
            </div>
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small" title={<Space><EditOutlined />Field properties</Space>}>
            {!s ? <Typography.Text type="secondary">Select a field on the form</Typography.Text> : (
              <Space direction="vertical" style={{ width: '100%' }}>
                <Input addonBefore="Label" value={s.label} onChange={(e) => upd(sel!, { label: e.target.value })} />
                <Select value={s.type} onChange={(t) => upd(sel!, { type: t })} options={PALETTE.map((p) => ({ value: p.type, label: p.label }))} style={{ width: '100%' }} />
                <Space><Switch checked={!!s.required} onChange={(v) => upd(sel!, { required: v })} /> Required</Space>
                {s.type === 'select' && <Input.TextArea rows={2} value={String(s.options ?? '')} onChange={(e) => upd(sel!, { options: e.target.value })} placeholder="Comma-separated options" />}
              </Space>
            )}
          </Card>
          <Card size="small" title="Phone preview" style={{ marginTop: 12 }}>
            {fields.length ? <DynamicForm key={JSON.stringify(fields)} fields={fields.map((f, i) => ({ ...f, key: `f${i}` }))} /> : <Typography.Text type="secondary">Nothing to preview</Typography.Text>}
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export function FormSubmissions() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['form-subs', id], queryFn: async () => (await api.get(`/forms/${id}/submissions`)).data });
  const fields: any[] = q.data?.template.fields ?? [];
  return (
    <div>
      <PageTitle title={`Submissions · ${q.data?.template.name ?? ''}`} />
      <Card size="small">
        {!q.data?.rows?.length && !q.isLoading ? <Alert type="info" showIcon message="No submissions yet. Supervisors fill this form on their phone when the event happens (e.g. starting a trip)." /> : (
          <Table size="small" rowKey="id" loading={q.isLoading} dataSource={q.data?.rows} scroll={{ x: 'max-content' }} columns={[
            { title: 'When', dataIndex: 'submittedAt', render: formatDateTime }, { title: 'By', dataIndex: 'submittedBy' }, { title: 'Record', key: 'e', render: (_: any, r: any) => r.entityType ? `${r.entityType}` : '—' },
            ...fields.map((f) => ({ title: f.label, key: f.key, render: (_: any, r: any) => {
              const v = r.values?.[f.key];
              if (v === null || v === undefined || v === '') return '—';
              if (f.type === 'checkbox') return v ? 'Yes' : 'No';
              if (f.type === 'photo' || f.type === 'signature') return <Tag color="blue">attached</Tag>;
              if (f.type === 'gps') return <a href={`https://www.openstreetmap.org/?mlat=${String(v).split(',')[0]}&mlon=${String(v).split(',')[1]}#map=16/${String(v).split(',').join('/')}`} target="_blank" rel="noreferrer">{v}</a>;
              return String(v);
            } })),
          ]} />
        )}
      </Card>
    </div>
  );
}
