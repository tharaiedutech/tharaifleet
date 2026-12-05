import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Col, Divider, Form, Row, Space, Spin, Steps, Tabs, Typography, type FormInstance } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { RESOURCES, type FieldDef } from '@tharai/shared';
import { errMsg, fieldErrors } from '../api/client';
import { useRecord, useSave } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { PageTitle } from '../layout/AppShell';
import { Attachments } from './Attachments';
import { BulkUpload } from './BulkUpload';
import { FieldInput } from './FieldInput';

export interface FormWizardProps {
  resource: string;
  basePath: string;
  /** content above the form (e.g. "Fetch Vehicle Details") — receives the form instance */
  header?: (form: FormInstance, isNew: boolean) => ReactNode;
  /** document types for the attachments section (edit mode) */
  docTypes?: string[];
  attachmentEntity?: string;
  /** after save: go to list (default) or stay to attach docs */
  stayAfterCreate?: boolean;
  /** extra content per step index */
  stepExtra?: Record<number, (form: FormInstance) => ReactNode>;
  /** override a field's input */
  inputs?: Record<string, (form: FormInstance) => ReactNode>;
}

function label(f: FieldDef) {
  return (
    <span>
      {f.label}
      {!f.required && f.type !== 'bool' && (
        <Typography.Text type="secondary" style={{ fontSize: 11, marginLeft: 4 }}>
          (Optional)
        </Typography.Text>
      )}
    </span>
  );
}

function FieldItem({ f, form, inputs }: { f: FieldDef; form: FormInstance; inputs?: FormWizardProps['inputs'] }) {
  const dep = Form.useWatch(f.showIf?.field ?? '__none__', form);
  // dependent dropdown: e.g. Route options narrowed to the chosen Site
  const filterKey = Form.useWatch((vals: Record<string, any>) => {
    if (!f.ref?.filterBy) return '';
    return JSON.stringify(Object.fromEntries(Object.entries(f.ref.filterBy).map(([param, field]) => [param, vals?.[field] ?? undefined])));
  }, form);
  const params = filterKey ? (JSON.parse(filterKey) as Record<string, unknown>) : undefined;
  if (f.showIf && dep !== f.showIf.equals) return null;
  const span = f.span ?? (f.type === 'textarea' ? 16 : 8);
  return (
    <Col xs={24} md={Math.min(24, span * 1.5)} lg={span}>
      <Form.Item
        name={f.name}
        label={label(f)}
        tooltip={f.help}
        required={f.required}
        rules={f.required && f.type !== 'bool' ? [{ validator: (_, v) => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? Promise.reject(new Error(`${f.label} is required`)) : Promise.resolve()) }] : []}
      >
        {inputs?.[f.name] ? inputs[f.name](form) : <FieldInput field={f} params={params} />}
      </Form.Item>
    </Col>
  );
}

function ChildrenEditor({ f }: { f: FieldDef }) {
  return (
    <Col span={24}>
      <Divider orientation="left" plain style={{ marginTop: 4 }}>
        {f.label}
      </Divider>
      <Form.List name={f.name}>
        {(items, { add, remove }) => (
          <>
            {items.map(({ key, name }) => (
              <Row key={key} gutter={8} align="bottom" wrap style={{ background: '#fafafa', borderRadius: 6, padding: '8px 8px 0', marginBottom: 8 }}>
                {(f.fields ?? []).map((cf) => (
                  <Col key={cf.name} xs={24} sm={12} md={Math.max(4, Math.floor(20 / (f.fields?.length ?? 1)))}>
                    <Form.Item name={[name, cf.name]} label={cf.label} rules={cf.required ? [{ required: true, message: `${cf.label} is required` }] : []} style={{ marginBottom: 8 }}>
                      <FieldInput field={cf} />
                    </Form.Item>
                  </Col>
                ))}
                <Col flex="none">
                  <Button danger type="text" icon={<DeleteOutlined />} onClick={() => remove(name)} style={{ marginBottom: 8 }} title="Remove" />
                </Col>
              </Row>
            ))}
            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({})}>
              Add {f.label.replace(/\s*\(.*\)$/, '').replace(/s$/, '').replace(/^Other /, '')}
            </Button>
          </>
        )}
      </Form.List>
    </Col>
  );
}

export function FormWizard(p: FormWizardProps) {
  const def = RESOURCES[p.resource];
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { can } = useAuth();
  const [form] = Form.useForm();
  const rec = useRecord(p.resource, id);
  const save = useSave(p.resource);
  const steps = def.steps ?? [def.label];
  const [step, setStep] = useState(0);
  const [tab, setTab] = useState('form');

  const editable = useMemo(() => def.fields.filter((f) => !f.readOnly && !f.virtual && !f.formHidden), [def]);
  const stepFields = (i: number) => editable.filter((f) => (f.step ?? 0) === i);

  useEffect(() => {
    if (rec.data) {
      const init: Record<string, any> = {};
      for (const f of editable) if (f.type !== 'password') init[f.name] = rec.data[f.name];
      form.setFieldsValue(init);
    } else if (isNew) {
      const init: Record<string, any> = {};
      const qs = new URLSearchParams(window.location.search);
      for (const f of editable) {
        if (f.type === 'bool' && f.name === 'isActive') init[f.name] = true;
        const v = qs.get(f.name); // prefill from ?field=value (e.g. Add Expense from a category tab)
        if (v !== null) init[f.name] = f.type === 'number' || f.type === 'money' ? Number(v) : f.type === 'bool' ? v === 'true' : v;
      }
      form.setFieldsValue(init);
    }
  }, [rec.data, isNew, editable, form]);

  const next = async () => {
    try {
      await form.validateFields(stepFields(step).map((f) => f.name));
      setStep(step + 1);
    } catch {
      message.warning('Please fix the highlighted fields');
    }
  };

  const submit = async () => {
    try {
      await form.validateFields();
    } catch (e: any) {
      const first = e?.errorFields?.[0]?.name?.[0];
      const f = editable.find((x) => x.name === first);
      if (f) setStep(f.step ?? 0);
      message.warning('Please fix the highlighted fields');
      return;
    }
    const values = form.getFieldsValue(true);
    const data: Record<string, unknown> = {};
    for (const f of editable) {
      if (!(f.name in values)) continue;
      if (f.type === 'password' && !values[f.name]) continue;
      data[f.name] = values[f.name] === undefined ? null : values[f.name];
    }
    try {
      const saved = await save.mutateAsync({ id, data });
      message.success(`${def.label} ${isNew ? 'added' : 'updated'}`);
      if (isNew && p.stayAfterCreate) navigate(`${p.basePath}/${saved.id}/edit`, { replace: true });
      else navigate(p.basePath);
    } catch (e) {
      const errs = fieldErrors(e);
      const names = Object.keys(errs).filter((k) => editable.some((f) => f.name === k.split('.')[0]));
      if (names.length) {
        form.setFields(names.map((n) => ({ name: n.split('.')[0], errors: [errs[n]] })));
        const f = editable.find((x) => x.name === names[0].split('.')[0]);
        if (f) setStep(f.step ?? 0);
      }
      message.error(errMsg(e));
    }
  };

  const renderStep = (i: number) => {
    const fs = stepFields(i);
    const groups: { section?: string; fields: FieldDef[] }[] = [];
    for (const f of fs) {
      const last = groups[groups.length - 1];
      if (last && last.section === f.section) last.fields.push(f);
      else groups.push({ section: f.section, fields: [f] });
    }
    return (
      <>
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.section && (
              <Divider orientation="left" plain style={{ marginTop: gi ? 8 : 0 }}>
                <Typography.Text strong>{g.section}</Typography.Text>
              </Divider>
            )}
            <Row gutter={16}>{g.fields.map((f) => (f.type === 'children' ? <ChildrenEditor key={f.name} f={f} /> : <FieldItem key={f.name} f={f} form={form} inputs={p.inputs} />))}</Row>
          </div>
        ))}
        {p.stepExtra?.[i]?.(form)}
      </>
    );
  };

  const formBody = (
    <Card>
      {p.header?.(form, isNew)}
      {steps.length > 1 && (
        <Steps current={step} onChange={(s) => (s < step ? setStep(s) : undefined)} items={steps.map((s) => ({ title: s }))} style={{ marginBottom: 20 }} size="small" responsive />
      )}
      <Form form={form} layout="vertical" requiredMark scrollToFirstError>
        {steps.map((_, i) => (
          <div key={i} style={{ display: i === step ? 'block' : 'none' }}>
            {renderStep(i)}
          </div>
        ))}
      </Form>
      {!isNew && (p.docTypes || p.attachmentEntity) && step === steps.length - 1 && (
        <>
          <Divider orientation="left" plain>
            <Typography.Text strong>Documents</Typography.Text>
          </Divider>
          <Attachments entityType={p.attachmentEntity ?? def.model} entityId={id!} docTypes={p.docTypes} />
        </>
      )}
      {isNew && p.docTypes && step === steps.length - 1 && <Alert type="info" showIcon style={{ marginTop: 8 }} message="You can attach documents (jpg/png/pdf) right after saving." />}
      <Divider style={{ margin: '16px 0' }} />
      <Space wrap style={{ display: 'flex', justifyContent: 'space-between' }}>
        <Button onClick={() => navigate(p.basePath)}>Cancel</Button>
        <Space>
          {step > 0 && <Button onClick={() => setStep(step - 1)}>Back</Button>}
          {step < steps.length - 1 && <Button onClick={next}>Next</Button>}
          {(step === steps.length - 1 || !isNew) && (
            <Button type="primary" loading={save.isPending} onClick={submit}>
              {isNew ? `Save ${def.label}` : 'Save changes'}
            </Button>
          )}
        </Space>
      </Space>
    </Card>
  );

  const title = isNew ? `Add ${def.label}` : `Edit ${def.label}`;
  if (!isNew && rec.isLoading) return <Spin style={{ display: 'block', margin: 80 }} />;

  return (
    <div>
      <PageTitle title={title} />
      {isNew && def.bulkUpload && can(def.module, 'add') ? (
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: 'form', label: title, children: formBody },
            { key: 'bulk', label: 'Bulk Upload', children: <Card><BulkUpload resource={p.resource} /></Card> },
          ]}
        />
      ) : (
        formBody
      )}
    </div>
  );
}
