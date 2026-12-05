import { enumOpts, opts, ResourceDef } from './types';
import { SEVERITIES } from './assets';

export const APPROVAL_MODULES = enumOpts({ EXPENSE: 'Expense', FUEL: 'Fuel entry', TRIP: 'Trip', ADVANCE: 'Employee advance', MAINTENANCE: 'Maintenance bill' });
/** resource key → approval module */
export const APPROVAL_RESOURCE_MODULE: Record<string, string> = { expenses: 'EXPENSE', 'fuel-entries': 'FUEL', trips: 'TRIP', advances: 'ADVANCE', 'maintenance-bills': 'MAINTENANCE' };
export const FORM_EVENTS = enumOpts({ TRIP_START: 'Trip start', TRIP_LIVE: 'Trip live', TRIP_END: 'Trip end', TRIP_COMPLETION: 'Trip completion', EXPENSE: 'Expense', FUEL: 'Fuel' });
export const FORM_FIELD_TYPES = enumOpts({ text: 'Text', number: 'Number', date: 'Date', select: 'Select', checkbox: 'Checkbox', photo: 'Photo', signature: 'Signature', gps: 'GPS location' });
export const ALERT_GROUPS = enumOpts({
  DOCUMENT_EXPIRY: 'Document Expiry', TYRE: 'Tyre', LOAN_EMI: 'Loan EMI', MAINTENANCE: 'Maintenance', BATTERY: 'Battery', VEHICLE_AGE: 'Vehicle Age', ATTENDANCE: 'Attendance', BIRTHDAY: 'Birthday', TASKS: 'Tasks',
});
export const TICKET_STAGES = enumOpts({ REPORTED: 'Reported', ASSIGNED: 'Assigned', INVESTIGATING: 'Investigating', RESOLVED: 'Resolved' });
export const TICKET_STATUS = enumOpts({ OPEN: 'Open', IN_PROGRESS: 'In Progress', RESOLVED: 'Resolved', CLOSED: 'Closed' });

/** Default alert rules created per company (Alert Settings) */
export const DEFAULT_ALERT_RULES: { key: string; group: string; name: string; daysBefore: number; repeatEveryDays?: number; ageThresholdYears?: number }[] = [
  { key: 'VEHICLE_DOCS', group: 'DOCUMENT_EXPIRY', name: 'Vehicle documents (insurance, FC, permit, tax, PUC)', daysBefore: 15, repeatEveryDays: 3 },
  { key: 'DRIVER_DOCS', group: 'DOCUMENT_EXPIRY', name: 'Driver documents (licence, badge, PVC, BGV, medical)', daysBefore: 15, repeatEveryDays: 3 },
  { key: 'TYRE_CONDITION', group: 'TYRE', name: 'Tyres in poor / critical condition or past target KM', daysBefore: 0, repeatEveryDays: 7 },
  { key: 'EMI_DUE', group: 'LOAN_EMI', name: 'Loan EMI due / overdue', daysBefore: 5, repeatEveryDays: 1 },
  { key: 'PM_DUE', group: 'MAINTENANCE', name: 'Preventive maintenance due / overdue', daysBefore: 0, repeatEveryDays: 2 },
  { key: 'BATTERY', group: 'BATTERY', name: 'Battery warranty expiring / service due', daysBefore: 15, repeatEveryDays: 7 },
  { key: 'VEHICLE_AGE', group: 'VEHICLE_AGE', name: 'Vehicle age crossed threshold', daysBefore: 0, repeatEveryDays: 30, ageThresholdYears: 12 },
  { key: 'ATTENDANCE_MISSING', group: 'ATTENDANCE', name: "Yesterday's attendance not entered", daysBefore: 0, repeatEveryDays: 1 },
  { key: 'BIRTHDAY', group: 'BIRTHDAY', name: 'Driver & employee birthdays today', daysBefore: 0, repeatEveryDays: 365 },
  { key: 'TASKS', group: 'TASKS', name: 'Pending approvals, old open tickets & job cards', daysBefore: 3, repeatEveryDays: 1 },
];

export const contracts: ResourceDef = {
  key: 'contracts',
  model: 'contract',
  module: 'contracts',
  label: 'Contract',
  labelPlural: 'Contracts',
  titleField: 'contractNo',
  steps: ['Contract', 'Rates & Limits', 'Vehicles & Routes'],
  searchFields: ['contractNo', 'remarks'],
  dateField: 'validFrom',
  siteField: 'siteId',
  autoCodes: { contractNo: 'CTR' },
  defaultSort: { field: 'validFrom', dir: 'desc' },
  kpis: [
    { key: 'total', label: 'Total Contracts', type: 'count', color: 'blue' },
    { key: 'active', label: 'Active', type: 'count', where: { status: 'ACTIVE' }, color: 'green', filter: { status: 'ACTIVE' } },
    { key: 'value', label: 'Base Monthly Value', type: 'sum', field: 'baseMonthlyRent', where: { status: 'ACTIVE' }, format: 'money', color: 'purple' },
    { key: 'km', label: 'Configured KM / month', type: 'sum', field: 'kmLimit', where: { status: 'ACTIVE' }, color: 'cyan' },
    { key: 'expiring', label: 'Ending in 60 days', type: 'expiring', field: 'validTo', days: 60, where: { status: 'ACTIVE' }, color: 'orange' },
  ],
  filters: [
    { name: 'clientId', label: 'Client', type: 'ref', ref: { resource: 'clients' } },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ DRAFT: 'Draft', ACTIVE: 'Active', EXPIRED: 'Expired', TERMINATED: 'Terminated' }) },
    { name: 'fuelModel', label: 'Fuel model', type: 'select', options: enumOpts({ CLIENT_PAID: 'Client-paid', INCLUDED: 'Included', FUEL_REVISION: 'Fuel revision' }) },
  ],
  fields: [
    { name: 'contractNo', label: 'Contract No', type: 'text', step: 0, list: true, help: 'Blank = auto' },
    { name: 'clientId', label: 'Client', type: 'ref', required: true, ref: { resource: 'clients' }, step: 0, list: true },
    { name: 'siteId', label: 'Site', type: 'ref', ref: { resource: 'sites' }, step: 0, list: true },
    { name: 'status', label: 'Status', type: 'select', required: true, options: enumOpts({ DRAFT: 'Draft', ACTIVE: 'Active', EXPIRED: 'Expired', TERMINATED: 'Terminated' }), step: 0, list: true },
    { name: 'validFrom', label: 'Valid From', type: 'date', required: true, step: 0, list: true },
    { name: 'validTo', label: 'Valid To', type: 'date', step: 0, list: true, expiry: true },
    { name: 'remarks', label: 'Remarks', type: 'textarea', step: 0, span: 16 },
    { name: 'fuelModel', label: 'Fuel Model', type: 'select', required: true, options: enumOpts({ CLIENT_PAID: 'Client-paid', INCLUDED: 'Included in rent', FUEL_REVISION: 'Fuel revision clause' }), step: 1, list: true },
    { name: 'baseFuelRate', label: 'Base Fuel Rate (₹/L)', type: 'money', min: 0, step: 1, showIf: { field: 'fuelModel', equals: 'FUEL_REVISION' }, help: 'Rent is revised when diesel moves away from this rate' },
    { name: 'baseMonthlyRent', label: 'Base Rent / month', type: 'money', required: true, min: 0, step: 1, list: true },
    { name: 'kmLimit', label: 'KM Limit / month', type: 'number', min: 0, step: 1, list: true },
    { name: 'extraKmRate', label: 'Extra KM Rate (₹)', type: 'money', min: 0, step: 1, list: true },
    { name: 'hourLimit', label: 'Hour Limit / month', type: 'number', min: 0, step: 1 },
    { name: 'extraHourRate', label: 'Extra Hour Rate (₹)', type: 'money', min: 0, step: 1, list: true, listHidden: true },
    { name: 'vehicleIds', label: 'Vehicles', type: 'multiref', ref: { resource: 'vehicles', filterBy: { siteId: 'siteId' } }, step: 2, span: 24 },
    { name: 'routeIds', label: 'Routes', type: 'multiref', ref: { resource: 'routes', filterBy: { siteId: 'siteId' } }, step: 2, span: 24 },
    { name: 'vehiclesCount', label: 'Vehicles', type: 'number', virtual: true, list: true },
    { name: 'routesCount', label: 'Routes', type: 'number', virtual: true, list: true },
  ],
};

export const approvalWorkflows: ResourceDef = {
  key: 'approval-workflows',
  model: 'approvalWorkflow',
  module: 'approvals.workflows',
  label: 'Approval Workflow',
  labelPlural: 'Approval Workflows',
  titleField: 'name',
  searchFields: ['name'],
  defaultSort: { field: 'name', dir: 'asc' },
  filters: [{ name: 'module', label: 'Module', type: 'select', options: APPROVAL_MODULES }],
  fields: [
    { name: 'name', label: 'Workflow Name', type: 'text', required: true, list: true },
    { name: 'module', label: 'Module', type: 'select', required: true, options: APPROVAL_MODULES, list: true },
    { name: 'siteId', label: 'Site', type: 'ref', ref: { resource: 'sites' }, list: true, help: 'Blank = all sites (a site-specific workflow wins)' },
    { name: 'minAmount', label: 'Applies above amount (₹)', type: 'money', min: 0, list: true, help: 'Blank = every record needs approval' },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
    { name: 'stepsSummary', label: 'Steps', type: 'text', virtual: true, list: true },
    {
      name: 'steps', label: 'Approval steps (in order)', type: 'children', span: 24,
      fields: [
        { name: 'name', label: 'Step name', type: 'text', required: true },
        { name: 'approverRoleId', label: 'Approver role', type: 'ref', ref: { resource: 'roles' } },
        { name: 'approverUserId', label: 'or specific user', type: 'ref', ref: { resource: 'users' } },
        { name: 'thresholdAmount', label: 'Only above ₹', type: 'number', min: 0 },
      ],
    },
  ],
};

export const tickets: ResourceDef = {
  key: 'tickets',
  model: 'ticket',
  module: 'tickets',
  label: 'Ticket',
  labelPlural: 'Tickets',
  titleField: 'subject',
  lookupExtra: 'ticketNo',
  steps: ['Classification', 'Details'],
  searchFields: ['ticketNo', 'subject', 'description', 'location'],
  dateField: 'createdAt',
  autoCodes: { ticketNo: 'TKT' },
  defaultSort: { field: 'createdAt', dir: 'desc' },
  kpis: [
    { key: 'open', label: 'Open', type: 'count', where: { status: { in: ['OPEN', 'IN_PROGRESS'] } }, color: 'orange', filter: { status: 'OPEN' } },
    { key: 'high', label: 'High / Critical open', type: 'count', where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, priority: { in: ['HIGH', 'CRITICAL'] } }, color: 'red' },
    { key: 'resolved', label: 'Resolved', type: 'count', where: { status: { in: ['RESOLVED', 'CLOSED'] } }, color: 'green', filter: { status: 'RESOLVED' } },
    { key: 'total', label: 'Total', type: 'count', color: 'blue' },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: TICKET_STATUS },
    { name: 'priority', label: 'Priority', type: 'select', options: SEVERITIES },
    { name: 'classification', label: 'Classification', type: 'select', options: enumOpts({ FLEET_INCIDENT: 'Fleet operational incident', SOFTWARE_ISSUE: 'Software issue' }) },
  ],
  fields: [
    { name: 'ticketNo', label: 'Ticket ID', type: 'text', readOnly: true, formHidden: true, list: true },
    { name: 'classification', label: 'Classification', type: 'select', required: true, options: enumOpts({ FLEET_INCIDENT: 'Fleet operational incident', SOFTWARE_ISSUE: 'Software issue' }), step: 0, list: true, listHidden: true },
    { name: 'category', label: 'Category', type: 'select', required: true, options: enumOpts({ COMPLAINT: 'Complaint', TECHNICAL: 'Technical issue' }), step: 0, list: true },
    { name: 'incidentType', label: 'Issue Type', type: 'select', options: opts('Late arrival', 'Vehicle breakdown', 'Driver behaviour', 'Accident', 'Route deviation', 'Cleanliness', 'AC not working', 'App bug', 'Data correction', 'Other'), step: 0, list: true },
    { name: 'reportFor', label: 'Report For', type: 'select', options: opts('Vehicle', 'Driver', 'Route', 'Site', 'Software'), step: 0, list: true },
    { name: 'priority', label: 'Priority', type: 'select', required: true, options: SEVERITIES, step: 0, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' }, step: 0, list: true, listHidden: true },
    { name: 'driverId', label: 'Driver', type: 'ref', ref: { resource: 'drivers' }, step: 0, list: true, listHidden: true },
    { name: 'routeId', label: 'Route', type: 'ref', ref: { resource: 'routes' }, step: 0 },
    { name: 'shiftCode', label: 'Shift', type: 'select', master: 'SHIFT', step: 0 },
    { name: 'subject', label: 'Subject', type: 'text', required: true, step: 1, list: true, span: 16 },
    { name: 'occurredAt', label: 'Date & time', type: 'datetime', step: 1 },
    { name: 'location', label: 'Location', type: 'text', step: 1 },
    { name: 'description', label: 'Description', type: 'textarea', step: 1, span: 24 },
    { name: 'cause', label: 'Cause', type: 'textarea', step: 1, span: 12 },
    { name: 'responsiblePerson', label: 'Responsible person', type: 'text', step: 1 },
    { name: 'workflowStage', label: 'Workflow Stage', type: 'select', options: TICKET_STAGES, readOnly: true, formHidden: true, list: true },
    { name: 'status', label: 'Status', type: 'select', options: TICKET_STATUS, readOnly: true, formHidden: true, list: true },
    { name: 'reportedBy', label: 'User', type: 'text', virtual: true, list: true },
    { name: 'attachmentsCount', label: 'Attachments', type: 'number', virtual: true, list: true, listHidden: true },
    { name: 'createdAt', label: 'Created', type: 'datetime', readOnly: true, formHidden: true, list: true },
    { name: 'closedAt', label: 'Closed', type: 'datetime', readOnly: true, formHidden: true, list: true },
  ],
};

export const formTemplates: ResourceDef = {
  key: 'form-templates',
  model: 'formTemplate',
  module: 'forms',
  label: 'Form Template',
  labelPlural: 'Form Templates',
  titleField: 'name',
  searchFields: ['name'],
  defaultSort: { field: 'name', dir: 'asc' },
  filters: [{ name: 'event', label: 'Event', type: 'select', options: FORM_EVENTS }],
  fields: [
    { name: 'name', label: 'Form Name', type: 'text', required: true, list: true },
    { name: 'event', label: 'Attached to event', type: 'select', required: true, options: FORM_EVENTS, list: true },
    { name: 'siteIds', label: 'Sites (blank = all)', type: 'multiref', ref: { resource: 'sites' }, span: 16 },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
    { name: 'version', label: 'Version', type: 'number', readOnly: true, formHidden: true, list: true },
    { name: 'fieldCount', label: 'Fields', type: 'number', virtual: true, list: true },
    { name: 'submissionCount', label: 'Submissions', type: 'number', virtual: true, list: true },
    {
      name: 'fields', label: 'Fields', type: 'children', json: true, span: 24,
      fields: [
        { name: 'label', label: 'Label', type: 'text', required: true },
        { name: 'type', label: 'Type', type: 'select', required: true, options: FORM_FIELD_TYPES },
        { name: 'required', label: 'Required', type: 'bool' },
        { name: 'options', label: 'Options (comma-separated)', type: 'text' },
      ],
    },
  ],
};

export const alertRules: ResourceDef = {
  key: 'alert-rules',
  model: 'alertRule',
  module: 'alerts',
  label: 'Alert Rule',
  labelPlural: 'Alert Settings',
  titleField: 'name',
  searchFields: ['name', 'key'],
  defaultSort: { field: 'group', dir: 'asc' },
  filters: [{ name: 'group', label: 'Group', type: 'select', options: ALERT_GROUPS }],
  fields: [
    { name: 'group', label: 'Group', type: 'select', required: true, options: ALERT_GROUPS, list: true },
    { name: 'key', label: 'Key', type: 'text', required: true, readOnly: true, formHidden: true, list: true, listHidden: true },
    { name: 'name', label: 'Alert', type: 'text', required: true, list: true, span: 16 },
    { name: 'isEnabled', label: 'Enabled', type: 'bool', list: true },
    { name: 'daysBefore', label: 'Days Before', type: 'number', min: 0, max: 365, list: true },
    { name: 'repeatEveryDays', label: 'Repeat every (days)', type: 'number', min: 1, max: 365, list: true },
    { name: 'ageThresholdYears', label: 'Age threshold (years)', type: 'number', min: 1, max: 40, list: true, listHidden: true },
    { name: 'sendSms', label: 'SMS', type: 'bool', list: true },
    { name: 'sendEmail', label: 'Email', type: 'bool', list: true },
    { name: 'sendWhatsapp', label: 'WhatsApp', type: 'bool', list: true },
    { name: 'phones', label: 'Phone numbers (comma-separated)', type: 'text', span: 12, list: true, listHidden: true },
    { name: 'emails', label: 'Emails (comma-separated)', type: 'text', span: 12, list: true, listHidden: true },
  ],
};

export const customReports: ResourceDef = {
  key: 'custom-reports',
  model: 'customReport',
  module: 'custom-reports',
  label: 'Custom Report',
  labelPlural: 'Custom Reports',
  titleField: 'name',
  searchFields: ['name', 'module'],
  defaultSort: { field: 'updatedAt', dir: 'desc' },
  fields: [
    { name: 'name', label: 'Report Name', type: 'text', required: true, list: true },
    { name: 'module', label: 'Module', type: 'text', required: true, list: true },
    { name: 'isShared', label: 'Shared with all users', type: 'bool', list: true },
    { name: 'createdAt', label: 'Created', type: 'date', readOnly: true, formHidden: true, list: true },
  ],
};

export const budgetPlans: ResourceDef = {
  key: 'budget-plans',
  model: 'budgetPlan',
  module: 'budget.matrix',
  label: 'Budget Plan',
  labelPlural: 'Budget Plans',
  titleField: 'name',
  searchFields: ['name'],
  defaultSort: { field: 'year', dir: 'desc' },
  fields: [
    { name: 'name', label: 'Plan Name', type: 'text', required: true, list: true },
    { name: 'month', label: 'Month', type: 'number', required: true, min: 1, max: 12, list: true },
    { name: 'year', label: 'Year', type: 'number', required: true, min: 2020, max: 2100, list: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ DRAFT: 'Draft', FINAL: 'Final' }), list: true },
  ],
};

/** Modules available to the Custom Report builder (resource keys) */
export const CUSTOM_REPORT_MODULES = ['trips', 'fuel-entries', 'expenses', 'maintenance-bills', 'vehicles', 'drivers', 'tyres', 'batteries', 'daybook', 'payslips', 'loans', 'tickets', 'challans', 'employees'];
