import { Result, Spin } from 'antd';
import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { MENU } from '@tharai/shared';
import { useAuth } from './auth/AuthContext';
import AppShell from './layout/AppShell';
import { MasterValueForm, MasterValuesList, RoleForm, RolePermissions, RolesList, UserForm, UsersList } from './pages/admin';
import DashboardPage from './pages/DashboardPage';
import { DriverForm, DriversList, SupportStaffForm, SupportStaffList } from './pages/drivers';
import LoginPage from './pages/LoginPage';
import MobileHome from './pages/MobileHome';
import { BranchesList, BranchForm, ClientForm, ClientsList, RouteForm, RoutesList, SiteForm, SitesList, ZoneForm, ZonesList } from './pages/org';
import { SupervisorAttendance, SupervisorForm, SupervisorsList } from './pages/people';
import Placeholder from './pages/Placeholder';
import { ChallanForm, ChallansPage, VehicleForm, VehiclesList } from './pages/vehicles';
import { DriverAttendance, DriverAttendancePlot, Performance, VehicleAttendance, VehicleAttendancePlot } from './pages/attendance';
import {
  AdBlueDistributionForm, AdBlueDistributionList, AdBlueEntryForm, AdBlueEntryList, AdBluePurchaseForm, AdBluePurchaseList, AdBlueReturnForm, AdBlueReturnList,
  BowserEntriesPage, BowserEntryForm, BowserForm, FuelCalendar, FuelCardPage, FuelDashboard, FuelEntriesList, FuelEntryForm, FuelStationForm, FuelStationsList, MileageReport,
} from './pages/fuel';
import { MobileAttendance, MobileExpense, MobileFuel, MobileTrips } from './pages/mobile';
import { EmployeeAttendance, EmployeeAttendancePlot, EmployeeForm, EmployeesList } from './pages/employees';
import { BankAccountForm, BankAccountsList, DayBookForm, DayBookPage, ExpenseCategoriesList, ExpenseCategoryForm, ExpenseForm, ExpensesPage } from './pages/finance';
import { AdvanceForm, AdvancesList, LoanDashboard, LoanForm, LoansPage } from './pages/loans';
import {
  TyreAllocation, TyreCalendar, TyreDashboard, TyreDistribution, TyreInspectionForm, TyreItemForm, TyreItemsList, TyrePurchaseForm, TyrePurchaseList, TyreRetreadForm, TyreRetreadList, TyreScrapForm, TyreScrapList, TyreStatus,
} from './pages/tyres';
import {
  IncidentForm, IncidentsList, JobCardForm, JobCardsList, MaintenanceBillForm, MaintenanceBillsList, MaintenanceDashboard, PmRuleForm, PmRulesList, VendorForm, VendorsList, WarrantiesList, WarrantyForm,
} from './pages/maintenance';
import { BatteriesList, BatteryDashboard, BatteryForm, BatteryServiceForm, BatteryServicesList } from './pages/battery';
import { GpsDeviceForm, GpsDevicesList, GpsVendorForm, GpsVendorsList, LiveTracking } from './pages/gps';
import { AssignmentForm, AssignmentsList, PayrollComponentForm, PayrollComponentsList, PayrollTemplateForm, PayrollTemplatesList, RunPayroll } from './pages/payroll';
import SiteDashboard from './pages/SiteDashboard';
import { CustomReportBuilder, CustomReportsList, NotificationsPage, ReportsPage } from './pages/reports';
import { BudgetAnalytics, BudgetComparison, BudgetMatrix, BudgetPlanForm, ContractForm, ContractsList, ZoneAnalytics } from './pages/planning';
import { AlertSettings, ApprovalsPage, TicketForm, TicketsPage, WorkflowForm, WorkflowsList } from './pages/workflow';
import { FormBuilder, FormSubmissions, FormTemplatesList } from './pages/forms';
import { DailyPlanning, MasterTripSheet, RouteTemplateForm, ScheduleTrip, TripCalendar, TripDashboard, TripForm, TripsList } from './pages/trips';

/** Page guarded by a permission module (view, or add/edit for forms) */
function Guard({ module, action = 'view', el }: { module: string; action?: 'view' | 'add' | 'edit'; el: ReactElement }) {
  const { can } = useAuth();
  if (!can(module, action)) return <Result status="403" title="No access" subTitle={`Your role does not have "${action}" permission for this page.`} />;
  return el;
}

/** list + /new + /:id/edit routes for a resource page */
function crud(path: string, module: string, list: ReactElement, form: ReactElement, inactive?: ReactElement) {
  return [
    <Route key={path} path={path} element={<Guard module={module} el={list} />} />,
    inactive && <Route key={path + '/inactive'} path={`${path}/inactive`} element={<Guard module={module} el={inactive} />} />,
    <Route key={path + '/new'} path={`${path}/new`} element={<Guard module={module} action="add" el={form} />} />,
    <Route key={path + '/edit'} path={`${path}/:id/edit`} element={<Guard module={module} action="edit" el={form} />} />,
  ];
}

const BUILT = new Set([
  '/dashboard', '/vehicles', '/vehicles/inactive', '/vehicles/challans', '/drivers', '/drivers/inactive', '/drivers/support-staff',
  '/sites', '/routes', '/zones', '/branches', '/branches/inactive', '/clients', '/supervisors', '/supervisors/inactive', '/supervisors/attendance',
  '/settings/users', '/settings/roles', '/settings/master-values',
  // Phase 2
  '/vehicles/attendance', '/vehicles/attendance-plot', '/vehicles/performance', '/drivers/attendance', '/drivers/attendance-plot', '/drivers/performance',
  '/trips/dashboard', '/trips', '/trips/planning', '/trips/schedule', '/trips/calendar', '/trips/master',
  '/fuel/dashboard', '/fuel/mileage', '/fuel/calendar', '/fuel/entries', '/fuel/bowser', '/fuel/stations', '/fuel/card',
  '/adblue/purchase', '/adblue/distribution', '/adblue/entry', '/adblue/return', '/sites/dashboard',
  // Phase 3
  '/employees', '/employees/inactive', '/employees/attendance', '/employees/attendance-plot', '/payroll/components', '/payroll/templates', '/payroll/run',
  '/daybook', '/expenses', '/loans/dashboard', '/loans', '/loans/advances', '/bank-accounts',
  // Phase 4
  '/tyres/dashboard', '/tyres/calendar', '/tyres', '/tyres/distribution', '/tyres/allocation', '/tyres/retread', '/tyres/scrap', '/tyres/status',
  '/maintenance/dashboard', '/maintenance/bills', '/maintenance/pm', '/maintenance/incidents', '/maintenance/jobcards', '/maintenance/warranty', '/maintenance/vendors',
  '/battery/dashboard', '/battery', '/battery/service', '/gps', '/gps/vendors', '/drivers/live',
  // Phase 5
  '/zones/analytics', '/contracts', '/budget/matrix', '/budget/comparison', '/budget/analytics', '/reports', '/reports/custom',
  '/approvals', '/approvals/workflows', '/tickets', '/settings/forms', '/settings/alerts',
]);

export default function App() {
  const { me, loading } = useAuth();
  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: '40vh' }} />;
  if (!me)
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );

  const home = me.user.supervisorId && window.innerWidth < 768 ? '/m' : '/dashboard';
  return (
    <Routes>
      <Route path="/m" element={<MobileHome />} />
      <Route path="/m/trips" element={<Guard module="trips" action="edit" el={<MobileTrips />} />} />
      <Route path="/m/fuel" element={<Guard module="fuel-entries" action="add" el={<MobileFuel />} />} />
      <Route path="/m/attendance" element={<Guard module="vehicles.attendance" action="edit" el={<MobileAttendance />} />} />
      <Route path="/m/expense" element={<Guard module="expenses" action="add" el={<MobileExpense />} />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to={home} replace />} />
        <Route path="/login" element={<Navigate to={home} replace />} />
        <Route path="/dashboard" element={<Guard module="dashboard" el={<DashboardPage />} />} />
        {crud('/vehicles/challans', 'challans', <ChallansPage />, <ChallanForm />)}
        {/* ── Phase 2 ── */}
        <Route path="/vehicles/attendance" element={<Guard module="vehicles.attendance" el={<VehicleAttendance />} />} />
        <Route path="/vehicles/attendance-plot" element={<Guard module="vehicles.attendance.plot" el={<VehicleAttendancePlot />} />} />
        <Route path="/vehicles/performance" element={<Guard module="vehicles.performance" el={<Performance kind="VEHICLE" />} />} />
        <Route path="/drivers/attendance" element={<Guard module="drivers.attendance" el={<DriverAttendance />} />} />
        <Route path="/drivers/attendance-plot" element={<Guard module="drivers.attendance.plot" el={<DriverAttendancePlot />} />} />
        <Route path="/drivers/performance" element={<Guard module="drivers.performance" el={<Performance kind="DRIVER" />} />} />
        <Route path="/trips/dashboard" element={<Guard module="trips.dashboard" el={<TripDashboard />} />} />
        <Route path="/trips/planning" element={<Guard module="trips.planning" el={<DailyPlanning />} />} />
        <Route path="/trips/schedule" element={<Guard module="trips.schedule" action="add" el={<ScheduleTrip />} />} />
        <Route path="/trips/calendar" element={<Guard module="trips.calendar" el={<TripCalendar />} />} />
        {crud('/trips/master', 'route-templates', <MasterTripSheet />, <RouteTemplateForm />)}
        {crud('/trips', 'trips', <TripsList />, <TripForm />)}
        <Route path="/fuel/dashboard" element={<Guard module="fuel.dashboard" el={<FuelDashboard />} />} />
        <Route path="/fuel/mileage" element={<Guard module="fuel.mileage" el={<MileageReport />} />} />
        <Route path="/fuel/calendar" element={<Guard module="fuel.calendar" el={<FuelCalendar />} />} />
        {crud('/fuel/entries', 'fuel-entries', <FuelEntriesList />, <FuelEntryForm />)}
        {crud('/fuel/bowser', 'bowser-entries', <BowserEntriesPage />, <BowserEntryForm />)}
        {crud('/fuel/bowsers', 'bowser-entries', <BowserEntriesPage />, <BowserForm />)}
        {crud('/fuel/stations', 'fuel-stations', <FuelStationsList />, <FuelStationForm />)}
        <Route path="/fuel/card" element={<Guard module="fuel-card" el={<FuelCardPage />} />} />
        {crud('/adblue/purchase', 'adblue.purchase', <AdBluePurchaseList />, <AdBluePurchaseForm />)}
        {crud('/adblue/distribution', 'adblue.distribution', <AdBlueDistributionList />, <AdBlueDistributionForm />)}
        {crud('/adblue/entry', 'adblue.entry', <AdBlueEntryList />, <AdBlueEntryForm />)}
        {crud('/adblue/return', 'adblue.return', <AdBlueReturnList />, <AdBlueReturnForm />)}
        <Route path="/sites/dashboard" element={<Guard module="sites.dashboard" el={<SiteDashboard />} />} />
        {/* ── Phase 3 ── */}
        <Route path="/employees/attendance" element={<Guard module="employees.attendance" el={<EmployeeAttendance />} />} />
        <Route path="/employees/attendance-plot" element={<Guard module="employees.attendance.plot" el={<EmployeeAttendancePlot />} />} />
        {crud('/employees', 'employees', <EmployeesList />, <EmployeeForm />, <EmployeesList inactive />)}
        {crud('/expenses/categories', 'expenses', <ExpenseCategoriesList />, <ExpenseCategoryForm />)}
        {crud('/expenses', 'expenses', <ExpensesPage />, <ExpenseForm />)}
        {crud('/daybook', 'daybook', <DayBookPage />, <DayBookForm />)}
        {crud('/bank-accounts', 'bank-accounts', <BankAccountsList />, <BankAccountForm />)}
        <Route path="/loans/dashboard" element={<Guard module="loans.dashboard" el={<LoanDashboard />} />} />
        {crud('/loans/advances', 'advances', <AdvancesList />, <AdvanceForm />)}
        {crud('/loans', 'loans', <LoansPage />, <LoanForm />)}
        {crud('/payroll/components', 'payroll.components', <PayrollComponentsList />, <PayrollComponentForm />)}
        {crud('/payroll/templates', 'payroll.templates', <PayrollTemplatesList />, <PayrollTemplateForm />)}
        {crud('/payroll/assignments', 'payroll.run', <AssignmentsList />, <AssignmentForm />)}
        <Route path="/payroll/run" element={<Guard module="payroll.run" el={<RunPayroll />} />} />
        {/* ── Phase 4 ── */}
        <Route path="/tyres/dashboard" element={<Guard module="tyres.dashboard" el={<TyreDashboard />} />} />
        <Route path="/tyres/calendar" element={<Guard module="tyres.calendar" el={<TyreCalendar />} />} />
        <Route path="/tyres/distribution" element={<Guard module="tyres.distribution" el={<TyreDistribution />} />} />
        <Route path="/tyres/allocation" element={<Guard module="tyres.allocation" el={<TyreAllocation />} />} />
        <Route path="/tyres/status" element={<Guard module="tyres.status" el={<TyreStatus />} />} />
        {crud('/tyres/items', 'tyres', <TyreItemsList />, <TyreItemForm />)}
        {crud('/tyres/inspections', 'tyres.status', <TyreStatus />, <TyreInspectionForm />)}
        {crud('/tyres/retread', 'tyres.retread', <TyreRetreadList />, <TyreRetreadForm />)}
        {crud('/tyres/scrap', 'tyres.scrap', <TyreScrapList />, <TyreScrapForm />)}
        {crud('/tyres', 'tyres', <TyrePurchaseList />, <TyrePurchaseForm />)}
        <Route path="/maintenance/dashboard" element={<Guard module="maintenance.dashboard" el={<MaintenanceDashboard />} />} />
        {crud('/maintenance/bills', 'maintenance.bills', <MaintenanceBillsList />, <MaintenanceBillForm />)}
        {crud('/maintenance/pm', 'maintenance.pm', <PmRulesList />, <PmRuleForm />)}
        {crud('/maintenance/incidents', 'maintenance.incidents', <IncidentsList />, <IncidentForm />)}
        {crud('/maintenance/jobcards', 'maintenance.jobcards', <JobCardsList />, <JobCardForm />)}
        {crud('/maintenance/warranty', 'maintenance.warranty', <WarrantiesList />, <WarrantyForm />)}
        {crud('/maintenance/vendors', 'vendors', <VendorsList />, <VendorForm />)}
        <Route path="/battery/dashboard" element={<Guard module="battery.dashboard" el={<BatteryDashboard />} />} />
        {crud('/battery/service', 'battery.service', <BatteryServicesList />, <BatteryServiceForm />)}
        {crud('/battery', 'battery', <BatteriesList />, <BatteryForm />, <BatteriesList inactive />)}
        {crud('/gps/vendors', 'gps.vendors', <GpsVendorsList />, <GpsVendorForm />)}
        {crud('/gps', 'gps', <GpsDevicesList />, <GpsDeviceForm />)}
        <Route path="/zones/analytics" element={<Guard module="zones.analytics" el={<ZoneAnalytics />} />} />
        {crud('/contracts', 'contracts', <ContractsList />, <ContractForm />)}
        <Route path="/budget/matrix" element={<Guard module="budget.matrix" el={<BudgetMatrix />} />} />
        <Route path="/budget/plans/new" element={<Guard module="budget.matrix" action="add" el={<BudgetPlanForm />} />} />
        <Route path="/budget/plans/:id/edit" element={<Guard module="budget.matrix" action="edit" el={<BudgetPlanForm />} />} />
        <Route path="/budget/comparison" element={<Guard module="budget.comparison" el={<BudgetComparison />} />} />
        <Route path="/budget/analytics" element={<Guard module="budget.analytics" el={<BudgetAnalytics />} />} />
        {crud('/reports/custom', 'custom-reports', <CustomReportsList />, <CustomReportBuilder />)}
        <Route path="/reports" element={<Guard module="reports" el={<ReportsPage />} />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        {crud('/approvals/workflows', 'approvals.workflows', <WorkflowsList />, <WorkflowForm />)}
        <Route path="/approvals" element={<Guard module="approvals" el={<ApprovalsPage />} />} />
        {crud('/tickets', 'tickets', <TicketsPage />, <TicketForm />)}
        <Route path="/settings/forms/:id/submissions" element={<Guard module="forms" el={<FormSubmissions />} />} />
        {crud('/settings/forms', 'forms', <FormTemplatesList />, <FormBuilder />)}
        <Route path="/settings/alerts" element={<Guard module="alerts" el={<AlertSettings />} />} />
        <Route path="/drivers/live" element={<Guard module="live-tracking" el={<LiveTracking />} />} />
        {crud('/vehicles', 'vehicles', <VehiclesList />, <VehicleForm />, <VehiclesList inactive />)}
        {crud('/drivers/support-staff', 'support-staff', <SupportStaffList />, <SupportStaffForm />)}
        {crud('/drivers', 'drivers', <DriversList />, <DriverForm />, <DriversList inactive />)}
        {crud('/sites', 'sites', <SitesList />, <SiteForm />)}
        {crud('/routes', 'routes', <RoutesList />, <RouteForm />)}
        {crud('/zones', 'zones', <ZonesList />, <ZoneForm />)}
        {crud('/branches', 'branches', <BranchesList />, <BranchForm />, <BranchesList inactive />)}
        {crud('/clients', 'clients', <ClientsList />, <ClientForm />)}
        <Route path="/supervisors/attendance" element={<Guard module="supervisors.attendance" el={<SupervisorAttendance />} />} />
        {crud('/supervisors', 'supervisors', <SupervisorsList />, <SupervisorForm />, <SupervisorsList inactive />)}
        {crud('/settings/users', 'users', <UsersList />, <UserForm />)}
        <Route path="/settings/roles/:id/permissions" element={<Guard module="roles" action="edit" el={<RolePermissions />} />} />
        {crud('/settings/roles', 'roles', <RolesList />, <RoleForm />)}
        {crud('/settings/master-values', 'master-values', <MasterValuesList />, <MasterValueForm />)}
        {MENU.flatMap((g) => g.children)
          .filter((c) => !BUILT.has(c.path))
          .map((c) => (
            <Route key={c.path} path={c.path} element={<Guard module={c.key} el={<Placeholder phase={c.phase} />} />} />
          ))}
        <Route path="*" element={<Result status="404" title="Page not found" />} />
      </Route>
    </Routes>
  );
}
