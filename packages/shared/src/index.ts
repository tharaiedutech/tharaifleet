export * from './format';
export * from './codes';
export * from './modules';
export * from './resources/types';
export * from './resources/validation';
export * from './resources/org';
export * from './resources/fleet';
export * from './resources/people';
export * from './resources/admin';
export * from './resources/ops';
export * from './resources/finance';
export * from './payroll';
export * from './resources/assets';
export * from './resources/phase5';
import { alertRules, approvalWorkflows, budgetPlans, contracts, customReports, formTemplates, tickets } from './resources/phase5';
import {
  batteries, batteryServices, gpsDevices, gpsVendors, incidents, jobCards, maintenanceBills, pmRules, tyreAllocations, tyreDistributions, tyreInspections, tyreItems, tyreRetreads, tyres, tyreScraps, vendors, warranties,
} from './resources/assets';
import {
  advances, bankAccounts, daybook, employees, expenseCategories, expenses, loans, payrollComponents, payrollTemplates, payslips, salaryAssignments,
} from './resources/finance';

import type { ResourceDef } from './resources/types';
import {
  adblueDistribution, adblueEntry, adbluePurchase, adblueReturn, bowserEntries, bowsers, fuelCard, fuelEntries, fuelStations, routeTemplates, trips,
} from './resources/ops';
import { branches, clients, routes, sites, zones } from './resources/org';
import { challans, vehicles } from './resources/fleet';
import { drivers, supervisors, supportStaff } from './resources/people';
import { masterValues, roles, users } from './resources/admin';

/** Registry of generic CRUD resources (grows each phase) */
export const RESOURCES: Record<string, ResourceDef> = Object.fromEntries(
  [
    branches, clients, zones, sites, routes, vehicles, challans, drivers, supportStaff, supervisors, users, roles, masterValues,
    // Phase 2
    trips, routeTemplates, fuelStations, bowsers, fuelEntries, bowserEntries, fuelCard, adbluePurchase, adblueDistribution, adblueEntry, adblueReturn,
    // Phase 3
    bankAccounts, daybook, expenseCategories, expenses, loans, advances, employees, payrollComponents, payrollTemplates, salaryAssignments, payslips,
    // Phase 4
    vendors, tyreItems, tyres, tyreDistributions, tyreAllocations, tyreInspections, tyreRetreads, tyreScraps, maintenanceBills, pmRules, incidents, jobCards, warranties,
    batteries, batteryServices, gpsVendors, gpsDevices,
    // Phase 5
    contracts, approvalWorkflows, tickets, formTemplates, alertRules, customReports, budgetPlans,
  ].map(
    (r) => [r.key, r],
  ),
);

export const APP_NAME = 'Tharai Fleet';
export const APP_VENDOR = 'Tharai Travelss';
export const APP_VERSION = '1.0.0';
