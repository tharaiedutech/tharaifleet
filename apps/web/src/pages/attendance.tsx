import { CloudUploadOutlined, DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Drawer, Space, Table, Upload } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { formatINR, formatIndianNumber } from '@tharai/shared';
import { api, download, errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AttendanceGrid, type AttendanceKind } from '../components/AttendanceGrid';
import { RefSelect } from '../components/FieldInput';
import { MonthlyGrid } from '../components/MonthlyGrid';
import { PageTitle } from '../layout/AppShell';

const c = (code: string) => (r: any) => r.counts?.[code] ?? 0;

/** "Bulk Upload Attendance": template (pre-filled with today's date) → upload → result */
export function AttendanceUpload({ kind }: { kind: AttendanceKind }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ saved: number; errors: { row: number; error: string }[] } | null>(null);
  const { message } = App.useApp();
  const qc = useQueryClient();
  return (
    <>
      <Button icon={<CloudUploadOutlined />} onClick={() => setOpen(true)}>
        Bulk Upload Attendance
      </Button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Bulk Upload Attendance" width={Math.min(640, window.innerWidth)} destroyOnClose>
        <Space direction="vertical" style={{ width: '100%' }}>
          <Alert type="info" showIcon message="One row per person/vehicle per day. Status uses the codes in the template's second sheet (e.g. P, A, HD, PL, WO, H). Existing entries for the same day are overwritten." />
          <Button icon={<DownloadOutlined />} onClick={() => download('/attendance/import/template', { kind }, `${kind.toLowerCase()}-attendance-template.xlsx`).catch((e) => message.error(errMsg(e)))}>
            Download template
          </Button>
          <Upload.Dragger
            accept=".xlsx"
            showUploadList={false}
            beforeUpload={async (file) => {
              const fd = new FormData();
              fd.append('file', file);
              fd.append('kind', kind);
              try {
                const { data } = await api.post('/attendance/import', fd);
                setResult(data);
                message.success(`${data.saved} entries saved`);
                qc.invalidateQueries({ queryKey: ['attendance'] });
                qc.invalidateQueries({ queryKey: ['attendance-plot'] });
              } catch (e) {
                message.error(errMsg(e));
              }
              return false;
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p>Click or drop the filled .xlsx</p>
          </Upload.Dragger>
          {result && (
            <>
              <Alert type={result.errors.length ? 'warning' : 'success'} showIcon message={`${result.saved} saved · ${result.errors.length} row(s) with errors`} />
              {result.errors.length > 0 && <Table size="small" rowKey="row" pagination={false} dataSource={result.errors} columns={[{ title: 'Row', dataIndex: 'row', width: 70 }, { title: 'Error', dataIndex: 'error' }]} />}
            </>
          )}
        </Space>
      </Drawer>
    </>
  );
}

export function VehicleAttendance() {
  return (
    <div>
      <PageTitle title="Vehicle Attendance" extra={<AttendanceUpload kind="VEHICLE" />} />
      <AttendanceGrid
        kind="VEHICLE"
        rowHeader="Vehicle"
        summary={[
          { key: 'op', label: 'Operated', value: c('OPERATED'), raw: c('OPERATED') },
          { key: 'nop', label: 'Non Operated', value: (r: any) => (r.counts.MECHANIC_SHED ?? 0) + (r.counts.BREAKDOWN ?? 0) + (r.counts.HALT ?? 0) + (r.counts.OTHERS ?? 0), raw: (r: any) => (r.counts.MECHANIC_SHED ?? 0) + (r.counts.BREAKDOWN ?? 0) + (r.counts.HALT ?? 0) + (r.counts.OTHERS ?? 0) },
          { key: 'ms', label: 'Shed', value: c('MECHANIC_SHED') },
          { key: 'bd', label: 'Breakdown', value: c('BREAKDOWN') },
          { key: 'n', label: 'No Entry', value: (r: any) => r.noEntry, raw: (r: any) => r.noEntry },
        ]}
      />
    </div>
  );
}

export function VehicleAttendancePlot() {
  return (
    <div>
      <PageTitle title="Vehicle Attendance Plot" />
      <AttendanceGrid kind="VEHICLE" rowHeader="Vehicle" summary={[]} defaultView="calendar" />
    </div>
  );
}

const driverSummary = [
  { key: 'p', label: 'Present', value: (r: any) => (r.counts.P ?? 0) + (r.counts.HD ?? 0) * 0.5, raw: (r: any) => (r.counts.P ?? 0) + (r.counts.HD ?? 0) * 0.5 },
  { key: 'pl', label: 'Paid Leaves', value: c('PL'), raw: c('PL') },
  { key: 'hd', label: 'Half Days', value: c('HD'), raw: c('HD') },
  { key: 'a', label: 'Absent', value: c('A'), raw: c('A') },
  { key: 'adv', label: 'Advance Amount', value: (r: any) => (r.advance ? formatINR(r.advance) : '—'), raw: (r: any) => r.advance ?? 0 },
];

export function DriverAttendance() {
  return (
    <div>
      <PageTitle title="Driver Attendance" extra={<AttendanceUpload kind="DRIVER" />} />
      <AttendanceGrid kind="DRIVER" rowHeader="Driver" summary={driverSummary} />
    </div>
  );
}

export function DriverAttendancePlot() {
  return (
    <div>
      <PageTitle title="Driver Attendance Plot" extra={<AttendanceUpload kind="DRIVER" />} />
      <AttendanceGrid kind="DRIVER" rowHeader="Driver" summary={driverSummary} defaultView="calendar" />
    </div>
  );
}

/** Vehicle / Driver performance: derived Operated–Non operated (Present–Absent) grid + trips & KM */
export function Performance({ kind }: { kind: 'VEHICLE' | 'DRIVER' }) {
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [siteId, setSiteId] = useState<string>();
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['performance', kind, month, siteId], queryFn: async () => (await api.get('/attendance/performance', { params: { kind, month, siteId } })).data });
  const v = kind === 'VEHICLE';
  return (
    <div>
      <PageTitle title={v ? 'Vehicle Performance' : 'Driver Performance'} />
      <MonthlyGrid
        days={q.data?.days ?? []}
        rows={q.data?.rows ?? []}
        codes={q.data?.codes ?? []}
        loading={q.isFetching}
        rowHeader={v ? 'Vehicle' : 'Driver'}
        exportName={`${kind.toLowerCase()}-performance-${month}`}
        cellTip={(r, d) => {
          const x = r.cells[d];
          return x ? `${x.trips} trip(s) · ${x.km} km${x.att ? ` · marked ${x.att}` : ''}` : 'No entry';
        }}
        cellText={(r, d, code) => (r.cells[d]?.trips ? r.cells[d].trips : code.short)}
        summary={[
          { key: 'g', label: v ? 'Operated Days' : 'Present', value: (r: any) => r.summary.good, raw: (r: any) => r.summary.good },
          { key: 'b', label: v ? 'Non Operated Days' : 'Absent', value: (r: any) => r.summary.bad, raw: (r: any) => r.summary.bad },
          { key: 'n', label: 'No Entry', value: (r: any) => r.summary.noEntry, raw: (r: any) => r.summary.noEntry },
          { key: 't', label: 'Total Trips', value: (r: any) => r.summary.trips, raw: (r: any) => r.summary.trips },
          { key: 'k', label: 'Total KM', value: (r: any) => formatIndianNumber(r.summary.km), raw: (r: any) => r.summary.km },
        ]}
        toolbar={
          <>
            <DatePicker picker="month" value={dayjs(month + '-01')} onChange={(d) => d && setMonth(d.format('YYYY-MM'))} format="MMM YYYY" allowClear={false} />
            <RefSelect resource="sites" value={siteId} onChange={setSiteId} placeholder="All sites" style={{ width: 200 }} />
          </>
        }
      />
      {!can(v ? 'vehicles.attendance' : 'drivers.attendance', 'edit') ? null : (
        <Alert style={{ marginTop: 8 }} type="info" showIcon message="Cells show the number of completed trips that day. Edit attendance on the Attendance page; trips count as operated/present automatically." />
      )}
    </div>
  );
}
