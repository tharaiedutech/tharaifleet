import { Card, Result } from 'antd';
import { PageTitle } from '../layout/AppShell';

/** Menu entries whose build phase has not started yet */
export default function Placeholder({ phase }: { phase: number }) {
  return (
    <div>
      <PageTitle />
      <Card>
        <Result status="info" title={`Planned for Phase ${phase}`} subTitle="This page is in the spec and will be built in that phase. Its database tables already exist." />
      </Card>
    </div>
  );
}
