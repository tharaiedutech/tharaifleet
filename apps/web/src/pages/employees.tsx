import { AttendanceGrid } from '../components/AttendanceGrid';
import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { PageTitle } from '../layout/AppShell';
import { AttendanceUpload } from './attendance';

const DOCS = ['Photo', 'Aadhaar', 'PAN', 'Certificates', 'Offer letter', 'Other'];

export const EmployeesList = ({ inactive }: { inactive?: boolean }) => <ListPage resource="employees" basePath="/employees" inactive={inactive} docTypes={DOCS} attachmentEntity="Employee" />;
export const EmployeeForm = () => <FormWizard resource="employees" basePath="/employees" docTypes={DOCS} attachmentEntity="Employee" stayAfterCreate />;

const c = (code: string) => (r: any) => r.counts?.[code] ?? 0;
const summary = [
  { key: 'p', label: 'Present', value: c('P'), raw: c('P') },
  { key: 'hd', label: 'Half', value: c('HD'), raw: c('HD') },
  { key: 'wo', label: 'Weekend', value: c('WO'), raw: c('WO') },
  { key: 'h', label: 'Holiday', value: c('H'), raw: c('H') },
  { key: 'pl', label: 'Paid Leave', value: c('PL'), raw: c('PL') },
  { key: 'a', label: 'Absent', value: c('A'), raw: c('A') },
];

export function EmployeeAttendance() {
  return (
    <div>
      <PageTitle title="Employee Attendance" extra={<AttendanceUpload kind="EMPLOYEE" />} />
      <AttendanceGrid kind="EMPLOYEE" rowHeader="Employee" scope="branch" summary={summary} />
    </div>
  );
}
export function EmployeeAttendancePlot() {
  return (
    <div>
      <PageTitle title="Employee Attendance Plot" />
      <AttendanceGrid kind="EMPLOYEE" rowHeader="Employee" scope="branch" summary={summary} defaultView="calendar" />
    </div>
  );
}
