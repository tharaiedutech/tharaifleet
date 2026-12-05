/**
 * Single source of truth for the sidebar menu AND permission module keys.
 * Each leaf `key` is a permission module (RolePermission.module).
 * `phase` marks when a page gets built; unbuilt pages show a placeholder.
 */

export type PermAction = 'view' | 'add' | 'edit' | 'delete' | 'export' | 'approve';
export const PERM_ACTIONS: PermAction[] = ['view', 'add', 'edit', 'delete', 'export', 'approve'];

export interface MenuLeaf {
  key: string;
  label: string;
  path: string;
  phase: number;
  /** extra pages that share this leaf's permission but are not in the menu */
  hidden?: boolean;
}
export interface MenuGroup {
  key: string;
  label: string;
  icon: string; // @ant-design/icons component name
  children: MenuLeaf[];
}

export const MENU: MenuGroup[] = [
  {
    key: 'home', label: 'Dashboard', icon: 'DashboardOutlined',
    children: [{ key: 'dashboard', label: 'Dashboard', path: '/dashboard', phase: 1 }],
  },
  {
    key: 'vehicle', label: 'Vehicle Management', icon: 'CarOutlined',
    children: [
      { key: 'vehicles', label: 'Active Vehicles', path: '/vehicles', phase: 1 },
      { key: 'vehicles.inactive', label: 'Inactive Vehicles', path: '/vehicles/inactive', phase: 1 },
      { key: 'challans', label: 'Traffic Fines', path: '/vehicles/challans', phase: 1 },
      { key: 'vehicles.attendance', label: 'Vehicle Attendance', path: '/vehicles/attendance', phase: 2 },
      { key: 'vehicles.attendance.plot', label: 'Attendance Plot', path: '/vehicles/attendance-plot', phase: 2 },
      { key: 'vehicles.performance', label: 'Vehicle Performance', path: '/vehicles/performance', phase: 2 },
    ],
  },
  {
    key: 'driver', label: 'Driver Management', icon: 'IdcardOutlined',
    children: [
      { key: 'drivers', label: 'Active Drivers', path: '/drivers', phase: 1 },
      { key: 'drivers.inactive', label: 'Inactive Drivers', path: '/drivers/inactive', phase: 1 },
      { key: 'support-staff', label: 'Supporting Staff', path: '/drivers/support-staff', phase: 1 },
      { key: 'drivers.attendance', label: 'Driver Attendance', path: '/drivers/attendance', phase: 2 },
      { key: 'drivers.attendance.plot', label: 'Attendance Plot', path: '/drivers/attendance-plot', phase: 2 },
      { key: 'drivers.performance', label: 'Driver Performance', path: '/drivers/performance', phase: 2 },
      { key: 'live-tracking', label: 'Live Tracking', path: '/drivers/live', phase: 4 },
    ],
  },
  {
    key: 'trip', label: 'Trip Management', icon: 'NodeIndexOutlined',
    children: [
      { key: 'trips.dashboard', label: 'Trip Dashboard', path: '/trips/dashboard', phase: 2 },
      { key: 'trips', label: 'Trip List', path: '/trips', phase: 2 },
      { key: 'trips.planning', label: 'Daily Planning', path: '/trips/planning', phase: 2 },
      { key: 'trips.schedule', label: 'Schedule Trip', path: '/trips/schedule', phase: 2 },
      { key: 'trips.calendar', label: 'Trip Calendar', path: '/trips/calendar', phase: 2 },
      { key: 'route-templates', label: 'Master Trip Sheet', path: '/trips/master', phase: 2 },
    ],
  },
  {
    key: 'fuel', label: 'Fuel Management', icon: 'FireOutlined',
    children: [
      { key: 'fuel.dashboard', label: 'Fuel Dashboard', path: '/fuel/dashboard', phase: 2 },
      { key: 'fuel.mileage', label: 'Mileage Report', path: '/fuel/mileage', phase: 2 },
      { key: 'fuel.calendar', label: 'Fuel Calendar', path: '/fuel/calendar', phase: 2 },
      { key: 'fuel-entries', label: 'Fuel Entry (Vehicle)', path: '/fuel/entries', phase: 2 },
      { key: 'bowser-entries', label: 'Fuel Entry (Bowser)', path: '/fuel/bowser', phase: 2 },
      { key: 'fuel-stations', label: 'Fuel Stations', path: '/fuel/stations', phase: 2 },
      { key: 'fuel-card', label: 'BPCL Fuel Card', path: '/fuel/card', phase: 2 },
    ],
  },
  {
    key: 'adblue', label: 'AdBlue', icon: 'ExperimentOutlined',
    children: [
      { key: 'adblue.purchase', label: 'Purchase', path: '/adblue/purchase', phase: 2 },
      { key: 'adblue.distribution', label: 'Distribution', path: '/adblue/distribution', phase: 2 },
      { key: 'adblue.entry', label: 'Entry (Vehicle)', path: '/adblue/entry', phase: 2 },
      { key: 'adblue.return', label: 'Return Record', path: '/adblue/return', phase: 2 },
    ],
  },
  {
    key: 'employee', label: 'Employee Management', icon: 'TeamOutlined',
    children: [
      { key: 'employees', label: 'Active Employees', path: '/employees', phase: 3 },
      { key: 'employees.inactive', label: 'Inactive Employees', path: '/employees/inactive', phase: 3 },
      { key: 'employees.attendance', label: 'Employee Attendance', path: '/employees/attendance', phase: 3 },
      { key: 'employees.attendance.plot', label: 'Attendance Plot', path: '/employees/attendance-plot', phase: 3 },
    ],
  },
  {
    key: 'payroll', label: 'Payroll', icon: 'WalletOutlined',
    children: [
      { key: 'payroll.components', label: 'Payroll Components', path: '/payroll/components', phase: 3 },
      { key: 'payroll.templates', label: 'Payroll Templates', path: '/payroll/templates', phase: 3 },
      { key: 'payroll.run', label: 'Run Payroll', path: '/payroll/run', phase: 3 },
    ],
  },
  {
    key: 'finance', label: 'Accounts', icon: 'AccountBookOutlined',
    children: [
      { key: 'daybook', label: 'Day Book', path: '/daybook', phase: 3 },
      { key: 'expenses', label: 'Expenses', path: '/expenses', phase: 3 },
      { key: 'loans.dashboard', label: 'Loan Dashboard', path: '/loans/dashboard', phase: 3 },
      { key: 'loans', label: 'Active Loans', path: '/loans', phase: 3 },
      { key: 'advances', label: 'Employee Advances', path: '/loans/advances', phase: 3 },
    ],
  },
  {
    key: 'site', label: 'Sites & Zones', icon: 'EnvironmentOutlined',
    children: [
      { key: 'sites.dashboard', label: 'Site Dashboard', path: '/sites/dashboard', phase: 2 },
      { key: 'sites', label: 'Sites', path: '/sites', phase: 1 },
      { key: 'routes', label: 'Routes', path: '/routes', phase: 1 },
      { key: 'zones.analytics', label: 'Zone Analytics', path: '/zones/analytics', phase: 5 },
      { key: 'zones', label: 'Zone List', path: '/zones', phase: 1 },
      { key: 'branches', label: 'Branches', path: '/branches', phase: 1 },
      { key: 'branches.inactive', label: 'Inactive Branches', path: '/branches/inactive', phase: 1 },
    ],
  },
  {
    key: 'tyre', label: 'Tyre Management', icon: 'ColumnHeightOutlined',
    children: [
      { key: 'tyres.dashboard', label: 'Tyre Dashboard', path: '/tyres/dashboard', phase: 4 },
      { key: 'tyres.calendar', label: 'Inspection Calendar', path: '/tyres/calendar', phase: 4 },
      { key: 'tyres', label: 'Purchase', path: '/tyres', phase: 4 },
      { key: 'tyres.distribution', label: 'Distribution', path: '/tyres/distribution', phase: 4 },
      { key: 'tyres.allocation', label: 'Allocation', path: '/tyres/allocation', phase: 4 },
      { key: 'tyres.retread', label: 'Retreading', path: '/tyres/retread', phase: 4 },
      { key: 'tyres.scrap', label: 'Scrap', path: '/tyres/scrap', phase: 4 },
      { key: 'tyres.status', label: 'Status Maintenance', path: '/tyres/status', phase: 4 },
    ],
  },
  {
    key: 'maintenance', label: 'Maintenance', icon: 'ToolOutlined',
    children: [
      { key: 'maintenance.dashboard', label: 'Maintenance Dashboard', path: '/maintenance/dashboard', phase: 4 },
      { key: 'maintenance.bills', label: 'Maintenance Entry', path: '/maintenance/bills', phase: 4 },
      { key: 'maintenance.pm', label: 'Preventive Maintenance', path: '/maintenance/pm', phase: 4 },
      { key: 'maintenance.incidents', label: 'Predictive & Breakdown', path: '/maintenance/incidents', phase: 4 },
      { key: 'maintenance.jobcards', label: 'Job Cards', path: '/maintenance/jobcards', phase: 4 },
      { key: 'maintenance.warranty', label: 'Warranty', path: '/maintenance/warranty', phase: 4 },
      { key: 'vendors', label: 'Vendors & Workshops', path: '/maintenance/vendors', phase: 4 },
    ],
  },
  {
    key: 'battery', label: 'Battery', icon: 'ThunderboltOutlined',
    children: [
      { key: 'battery.dashboard', label: 'Battery Dashboard', path: '/battery/dashboard', phase: 4 },
      { key: 'battery', label: 'Active Batteries', path: '/battery', phase: 4 },
      { key: 'battery.service', label: 'Service & Replacement', path: '/battery/service', phase: 4 },
    ],
  },
  {
    key: 'gps', label: 'GPS', icon: 'AimOutlined',
    children: [
      { key: 'gps', label: 'Active GPS', path: '/gps', phase: 4 },
      { key: 'gps.vendors', label: 'GPS Vendors', path: '/gps/vendors', phase: 4 },
    ],
  },
  {
    key: 'people', label: 'Supervisors', icon: 'SafetyCertificateOutlined',
    children: [
      { key: 'supervisors', label: 'Active Supervisors', path: '/supervisors', phase: 1 },
      { key: 'supervisors.inactive', label: 'Inactive Supervisors', path: '/supervisors/inactive', phase: 1 },
      { key: 'supervisors.attendance', label: 'Supervisor Attendance', path: '/supervisors/attendance', phase: 1 },
    ],
  },
  {
    key: 'contracts', label: 'Contracts', icon: 'FileProtectOutlined',
    children: [
      { key: 'contracts', label: 'Contracts', path: '/contracts', phase: 5 },
      { key: 'clients', label: 'Clients', path: '/clients', phase: 1 },
      { key: 'bank-accounts', label: 'Manage Bank', path: '/bank-accounts', phase: 3 },
    ],
  },
  {
    key: 'budget', label: 'Budget', icon: 'FundOutlined',
    children: [
      { key: 'budget.matrix', label: 'Fleet Budget Matrix', path: '/budget/matrix', phase: 5 },
      { key: 'budget.comparison', label: 'Budget Comparison', path: '/budget/comparison', phase: 5 },
      { key: 'budget.analytics', label: 'Budget Analytics', path: '/budget/analytics', phase: 5 },
    ],
  },
  {
    key: 'reports', label: 'Reports', icon: 'BarChartOutlined',
    children: [
      { key: 'reports', label: 'Reports', path: '/reports', phase: 5 },
      { key: 'custom-reports', label: 'Custom Reports', path: '/reports/custom', phase: 5 },
    ],
  },
  {
    key: 'workflow', label: 'Approvals & Issues', icon: 'AuditOutlined',
    children: [
      { key: 'approvals', label: 'Pending Approvals', path: '/approvals', phase: 5 },
      { key: 'approvals.workflows', label: 'Workflows', path: '/approvals/workflows', phase: 5 },
      { key: 'tickets', label: 'Tickets', path: '/tickets', phase: 5 },
    ],
  },
  {
    key: 'settings', label: 'Settings', icon: 'SettingOutlined',
    children: [
      { key: 'users', label: 'Users', path: '/settings/users', phase: 1 },
      { key: 'roles', label: 'Roles & Permissions', path: '/settings/roles', phase: 1 },
      { key: 'master-values', label: 'Dropdown Values', path: '/settings/master-values', phase: 1 },
      { key: 'forms', label: 'Form Creator', path: '/settings/forms', phase: 5 },
      { key: 'alerts', label: 'Alert Settings', path: '/settings/alerts', phase: 5 },
    ],
  },
];

/** Highest build phase delivered; menu items from later phases show a "P#" tag + placeholder page */
export const BUILT_PHASE = 5;

export const ALL_MODULE_KEYS: string[] = MENU.flatMap((g) => g.children.map((c) => c.key));

/** Permission of inactive pages follows the parent list, e.g. vehicles.inactive -> vehicles */
export function permissionKeyFor(moduleKey: string): string {
  return moduleKey.endsWith('.inactive') ? moduleKey.replace(/\.inactive$/, '') : moduleKey;
}

export const SYSTEM_ROLES = ['Admin', 'Manager', 'Accountant', 'Supervisor'] as const;
