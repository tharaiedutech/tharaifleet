import {
  AccountBookOutlined, AimOutlined, AuditOutlined, BarChartOutlined, CarOutlined, ColumnHeightOutlined, DashboardOutlined,
  EnvironmentOutlined, ExperimentOutlined, FileProtectOutlined, FireOutlined, FundOutlined, IdcardOutlined, NodeIndexOutlined,
  SafetyCertificateOutlined, SettingOutlined, TeamOutlined, ThunderboltOutlined, ToolOutlined, WalletOutlined, AppstoreOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';

const MAP: Record<string, ReactNode> = {
  AccountBookOutlined: <AccountBookOutlined />, AimOutlined: <AimOutlined />, AuditOutlined: <AuditOutlined />, BarChartOutlined: <BarChartOutlined />,
  CarOutlined: <CarOutlined />, ColumnHeightOutlined: <ColumnHeightOutlined />, DashboardOutlined: <DashboardOutlined />, EnvironmentOutlined: <EnvironmentOutlined />,
  ExperimentOutlined: <ExperimentOutlined />, FileProtectOutlined: <FileProtectOutlined />, FireOutlined: <FireOutlined />, FundOutlined: <FundOutlined />,
  IdcardOutlined: <IdcardOutlined />, NodeIndexOutlined: <NodeIndexOutlined />, SafetyCertificateOutlined: <SafetyCertificateOutlined />,
  SettingOutlined: <SettingOutlined />, TeamOutlined: <TeamOutlined />, ThunderboltOutlined: <ThunderboltOutlined />, ToolOutlined: <ToolOutlined />,
  WalletOutlined: <WalletOutlined />,
};
export const menuIcon = (name: string) => MAP[name] ?? <AppstoreOutlined />;
