import { FormWizard } from '../components/FormWizard';
import { ListPage } from '../components/ListPage';
import { AttendanceGrid } from '../components/AttendanceGrid';
import { PageTitle } from '../layout/AppShell';

export const SupervisorsList = ({ inactive }: { inactive?: boolean }) => <ListPage resource="supervisors" basePath="/supervisors" inactive={inactive} />;
export const SupervisorForm = () => <FormWizard resource="supervisors" basePath="/supervisors" />;

export function SupervisorAttendance() {
  return (
    <div>
      <PageTitle title="Supervisor Attendance" />
      <AttendanceGrid
        kind="SUPERVISOR"
        rowHeader="Supervisor"
        summary={[
          { key: 'p', label: 'Present', value: (r: any) => r.counts.P ?? 0, raw: (r: any) => r.counts.P ?? 0 },
          { key: 'a', label: 'Absent', value: (r: any) => r.counts.A ?? 0, raw: (r: any) => r.counts.A ?? 0 },
          { key: 'n', label: 'No Entry', value: (r: any) => r.noEntry, raw: (r: any) => r.noEntry },
        ]}
      />
    </div>
  );
}
