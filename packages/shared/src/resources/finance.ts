import { enumOpts, opts, ResourceDef } from './types';
import { BLOOD_GROUPS, GENDERS, SALARY_TYPES } from './people';
import { APPROVAL_STATES, PAYMENT_STATUS } from './ops';

export const PAYMENT_MODES = opts('Cash', 'UPI', 'NEFT', 'IMPS', 'Cheque', 'Card');
export const PERSON_CATEGORIES = enumOpts({ DRIVER: 'Driver', EMPLOYEE: 'Employee', SUPERVISOR: 'Supervisor' });
export const DAYBOOK_CATEGORIES = opts(
  'Client Receipt', 'Fuel', 'Salary', 'Driver Bata', 'Advance', 'Loan EMI', 'Maintenance', 'Tyre', 'RTO / Permits', 'Toll', 'Office Rent', 'Electricity', 'Insurance', 'Bank Charges', 'Capital', 'Other',
);

// ───────────────────────────── Bank accounts ─────────────────────────────

export const bankAccounts: ResourceDef = {
  key: 'bank-accounts',
  model: 'bankAccount',
  module: 'bank-accounts',
  label: 'Bank Account',
  labelPlural: 'Bank Accounts',
  titleField: 'bankName',
  lookupExtra: 'accountNo',
  searchFields: ['bankName', 'accountName', 'accountNo', 'ifsc'],
  defaultSort: { field: 'bankName', dir: 'asc' },
  kpis: [
    { key: 'count', label: 'Accounts', type: 'count', where: { isActive: true }, color: 'blue' },
    { key: 'opening', label: 'Total Opening Balance', type: 'sum', field: 'openingBalance', where: { isActive: true }, format: 'money', color: 'green' },
  ],
  fields: [
    { name: 'bankName', label: 'Bank / Book Name', type: 'text', required: true, list: true, placeholder: 'Indian Bank / Cash in Hand' },
    { name: 'accountName', label: 'Account Name', type: 'text', list: true },
    { name: 'accountNo', label: 'Account No', type: 'text', required: true, list: true },
    { name: 'ifsc', label: 'IFSC', type: 'text', list: true },
    { name: 'branchName', label: 'Branch', type: 'text', list: true, listHidden: true },
    { name: 'isCash', label: 'Cash book (not a bank)', type: 'bool', list: true, listHidden: true },
    { name: 'openingBalance', label: 'Opening Balance', type: 'money', list: true },
    { name: 'openingDate', label: 'Opening Balance as on', type: 'date', list: true },
    { name: 'currentBalance', label: 'Current Balance', type: 'money', virtual: true, list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};

// ───────────────────────────── Day book ─────────────────────────────

export const daybook: ResourceDef = {
  key: 'daybook',
  model: 'dayBookEntry',
  module: 'daybook',
  label: 'Day Book Entry',
  labelPlural: 'Day Book',
  titleField: 'description',
  searchFields: ['description', 'category', 'reference'],
  dateField: 'entryDate',
  bulkUpload: true,
  defaultSort: { field: 'entryDate', dir: 'desc' },
  kpis: [
    { key: 'credit', label: 'Total Credits', type: 'sum', field: 'amount', where: { type: 'CREDIT' }, format: 'money', color: 'green', filter: { type: 'CREDIT' } },
    { key: 'debit', label: 'Total Debits', type: 'sum', field: 'amount', where: { type: 'DEBIT' }, format: 'money', color: 'red', filter: { type: 'DEBIT' } },
  ],
  filters: [
    { name: 'type', label: 'Type', type: 'select', options: enumOpts({ CREDIT: 'Credit', DEBIT: 'Debit' }) },
    { name: 'category', label: 'Category', type: 'select', options: DAYBOOK_CATEGORIES },
    { name: 'bankAccountId', label: 'Account', type: 'ref', ref: { resource: 'bank-accounts' } },
  ],
  fields: [
    { name: 'entryDate', label: 'Date', type: 'date', required: true, list: true },
    { name: 'type', label: 'Type', type: 'select', required: true, options: enumOpts({ CREDIT: 'Credit (money in)', DEBIT: 'Debit (money out)' }), list: true },
    { name: 'category', label: 'Category', type: 'select', required: true, options: DAYBOOK_CATEGORIES, list: true },
    { name: 'description', label: 'Description', type: 'text', required: true, list: true, span: 16 },
    { name: 'amount', label: 'Amount', type: 'money', required: true, min: 0.01, list: true },
    { name: 'paymentMode', label: 'Payment Mode', type: 'select', options: PAYMENT_MODES, list: true },
    { name: 'bankAccountId', label: 'Account / Book', type: 'ref', ref: { resource: 'bank-accounts' }, list: true },
    { name: 'reference', label: 'Reference / Voucher No', type: 'text', list: true },
  ],
};

// ───────────────────────────── Expenses ─────────────────────────────

export const expenseCategories: ResourceDef = {
  key: 'expense-categories',
  model: 'expenseCategory',
  module: 'expenses',
  label: 'Expense Category',
  labelPlural: 'Expense Categories',
  titleField: 'name',
  searchFields: ['name'],
  defaultSort: { field: 'sortOrder', dir: 'asc' },
  fields: [
    { name: 'name', label: 'Category Name', type: 'text', required: true, list: true },
    {
      name: 'reportGroup', label: 'Report Group', type: 'select', list: true, help: 'Which P&L column this category rolls into',
      options: enumOpts({ MECHANICAL: 'Mechanical', RTO: 'RTO', BATTERY: 'Battery', TYRE: 'Tyre', DRIVER: 'Driver', OTHERS: 'Others' }),
    },
    { name: 'sortOrder', label: 'Sort Order', type: 'number', list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};

export const expenses: ResourceDef = {
  key: 'expenses',
  model: 'expense',
  module: 'expenses',
  label: 'Expense',
  labelPlural: 'Expenses',
  titleField: 'expenseType',
  searchFields: ['expenseType', 'remarks', 'approvedBy'],
  dateField: 'expenseDate',
  siteField: 'siteId',
  bulkUpload: true,
  defaultSort: { field: 'expenseDate', dir: 'desc' },
  kpis: [
    { key: 'total', label: 'Total Expenses', type: 'sum', field: 'amount', format: 'money', color: 'blue' },
    { key: 'paid', label: 'Paid', type: 'sum', field: 'paidAmount', format: 'money', color: 'green', filter: { paymentStatus: 'PAID' } },
    { key: 'remaining', label: 'Remaining Amount', type: 'sumDiff', field: 'amount', minus: 'paidAmount', format: 'money', color: 'red', filter: { paymentStatus: 'UNPAID' } },
    { key: 'count', label: 'Entries', type: 'count', color: 'purple' },
  ],
  filters: [
    { name: 'categoryId', label: 'Category', type: 'ref', ref: { resource: 'expense-categories' } },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
    { name: 'paymentStatus', label: 'Payment Status', type: 'select', options: PAYMENT_STATUS },
  ],
  fields: [
    { name: 'categoryId', label: 'Category', type: 'ref', required: true, ref: { resource: 'expense-categories' }, list: true },
    { name: 'expenseDate', label: 'Expense Date', type: 'date', required: true, list: true },
    { name: 'expenseType', label: 'Expense Type', type: 'text', required: true, list: true, placeholder: 'e.g. Wiring repair, Permit renewal' },
    { name: 'siteId', label: 'Site', type: 'ref', ref: { resource: 'sites' }, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles', filterBy: { siteId: 'siteId' } }, list: true },
    { name: 'driverId', label: 'Driver', type: 'ref', ref: { resource: 'drivers', filterBy: { siteId: 'siteId' } }, list: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true, min: 0.01, list: true },
    { name: 'paidAmount', label: 'Paid Amount', type: 'money', min: 0 },
    { name: 'approvedBy', label: 'Approved By', type: 'text', list: true },
    { name: 'remarks', label: 'Remarks', type: 'textarea', list: true, span: 16 },
    { name: 'remainingAmount', label: 'Remaining Amount', type: 'money', virtual: true, list: true },
    { name: 'billStatus', label: 'Bill Upload', type: 'text', virtual: true, list: true },
    { name: 'paymentStatus', label: 'Payment Status', type: 'select', options: PAYMENT_STATUS, readOnly: true, formHidden: true, list: true },
    { name: 'approvalState', label: 'Approval', type: 'select', options: APPROVAL_STATES, readOnly: true, formHidden: true, list: true, listHidden: true },
  ],
};

// ───────────────────────────── Loans & advances ─────────────────────────────

export const loans: ResourceDef = {
  key: 'loans',
  model: 'loan',
  module: 'loans',
  label: 'Loan',
  labelPlural: 'Loans',
  titleField: 'loanUid',
  lookupExtra: 'banker',
  steps: ['Loan Details', 'Repayment'],
  searchFields: ['loanUid', 'referenceId', 'banker', 'accountNo', 'remarks'],
  dateField: 'startDate',
  siteField: 'siteId',
  bulkUpload: true,
  autoCodes: { loanUid: 'LN' },
  defaultSort: { field: 'startDate', dir: 'desc' },
  kpis: [
    { key: 'active', label: 'Active Loans', type: 'count', where: { status: 'ACTIVE' }, color: 'blue', filter: { status: 'ACTIVE' } },
    { key: 'principal', label: 'Total Loan Amount', type: 'sum', field: 'principal', where: { status: 'ACTIVE' }, format: 'money', color: 'purple' },
    { key: 'emi', label: 'Monthly EMI', type: 'sum', field: 'emiAmount', where: { status: 'ACTIVE' }, format: 'money', color: 'orange' },
    { key: 'closed', label: 'Closed', type: 'count', where: { status: { in: ['CLOSED', 'FORECLOSED'] } }, color: 'green', filter: { status: 'CLOSED' } },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ ACTIVE: 'Active', CLOSED: 'Closed', FORECLOSED: 'Foreclosed' }) },
    { name: 'loanType', label: 'Loan Type', type: 'select', options: opts('Vehicle', 'Business', 'Property', 'Gold', 'Other') },
    { name: 'loanFor', label: 'Loan For', type: 'select', options: enumOpts({ VEHICLE: 'Vehicle', OTHER: 'Other' }) },
  ],
  fields: [
    { name: 'loanUid', label: 'Loan UID', type: 'text', step: 0, list: true, help: 'Blank = auto' },
    { name: 'loanType', label: 'Loan Type', type: 'select', required: true, options: opts('Vehicle', 'Business', 'Property', 'Gold', 'Other'), step: 0, list: true },
    { name: 'referenceId', label: 'Reference ID (lender a/c)', type: 'text', step: 0, list: true },
    { name: 'loanFor', label: 'Loan For', type: 'select', required: true, options: enumOpts({ VEHICLE: 'Vehicle', OTHER: 'Other' }), step: 0, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' }, step: 0, list: true, showIf: { field: 'loanFor', equals: 'VEHICLE' } },
    { name: 'vehicleType', label: 'Vehicle Type', type: 'text', virtual: true, list: true, listHidden: true },
    { name: 'seater', label: 'Seater', type: 'number', virtual: true, list: true, listHidden: true },
    { name: 'siteId', label: 'Site / Route', type: 'ref', ref: { resource: 'sites' }, step: 0, list: true },
    { name: 'banker', label: 'Banker / Financier', type: 'text', required: true, step: 0, list: true },
    { name: 'accountNo', label: 'Account No', type: 'text', step: 0, list: true, listHidden: true },
    { name: 'remarks', label: 'Remarks', type: 'textarea', step: 0, span: 16 },
    { name: 'principal', label: 'Total Loan', type: 'money', required: true, min: 1, step: 1, list: true },
    { name: 'interestPct', label: 'Interest % (p.a.)', type: 'number', required: true, min: 0, max: 60, step: 1, list: true },
    { name: 'tenureMonths', label: 'Tenure (months)', type: 'number', required: true, min: 1, max: 360, step: 1, list: true },
    { name: 'startDate', label: 'Start Date', type: 'date', required: true, step: 1, list: true },
    { name: 'emiDueDay', label: 'EMI Due Day (1–28)', type: 'number', required: true, min: 1, max: 28, step: 1 },
    { name: 'emiAmount', label: 'EMI Amount', type: 'money', min: 0, step: 1, list: true, help: 'Blank = calculated (reducing balance)' },
    { name: 'endDate', label: 'End Date', type: 'date', readOnly: true, formHidden: true, list: true },
    { name: 'outstanding', label: 'Outstanding', type: 'money', virtual: true, list: true },
    { name: 'totalEmis', label: 'Total EMIs', type: 'number', virtual: true, list: true, listHidden: true },
    { name: 'paidEmis', label: 'Paid', type: 'number', virtual: true, list: true },
    { name: 'pendingEmis', label: 'Pending', type: 'number', virtual: true, list: true },
    { name: 'nextDue', label: 'Due Date', type: 'date', virtual: true, list: true, expiry: true },
    { name: 'lastEmi', label: 'Last EMI', type: 'date', virtual: true, list: true, listHidden: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ ACTIVE: 'Active', CLOSED: 'Closed', FORECLOSED: 'Foreclosed' }), readOnly: true, formHidden: true, list: true },
  ],
};

export const advances: ResourceDef = {
  key: 'advances',
  model: 'employeeAdvance',
  module: 'advances',
  label: 'Advance',
  labelPlural: 'Employee Advances',
  titleField: 'advanceRef',
  searchFields: ['advanceRef', 'advanceType', 'approvedBy'],
  dateField: 'requestDate',
  bulkUpload: true,
  autoCodes: { advanceRef: 'ADV' },
  defaultSort: { field: 'requestDate', dir: 'desc' },
  kpis: [
    { key: 'active', label: 'Active Advances', type: 'count', where: { status: 'ACTIVE' }, color: 'blue', filter: { status: 'ACTIVE' } },
    { key: 'amount', label: 'Amount Given', type: 'sum', field: 'amount', format: 'money', color: 'purple' },
    { key: 'monthly', label: 'Monthly Recovery', type: 'sum', field: 'monthlyDeduction', where: { status: 'ACTIVE' }, format: 'money', color: 'orange' },
  ],
  filters: [
    { name: 'personCategory', label: 'For', type: 'select', options: PERSON_CATEGORIES },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ ACTIVE: 'Active', CLOSED: 'Closed' }) },
  ],
  fields: [
    { name: 'advanceRef', label: 'Advance Ref', type: 'text', list: true, help: 'Blank = auto' },
    { name: 'personCategory', label: 'Advance For', type: 'select', required: true, options: enumOpts({ DRIVER: 'Driver', EMPLOYEE: 'Employee' }), list: true },
    { name: 'driverId', label: 'Driver', type: 'ref', ref: { resource: 'drivers' }, list: true, showIf: { field: 'personCategory', equals: 'DRIVER' } },
    { name: 'employeeId', label: 'Employee', type: 'ref', ref: { resource: 'employees' }, list: true, showIf: { field: 'personCategory', equals: 'EMPLOYEE' } },
    { name: 'advanceType', label: 'Type', type: 'select', required: true, options: opts('Salary Advance', 'Personal Loan', 'Festival Advance', 'Medical', 'Other'), list: true },
    { name: 'requestDate', label: 'Request Date', type: 'date', required: true, list: true },
    { name: 'approvalDate', label: 'Approval Date', type: 'date', list: true, listHidden: true },
    { name: 'approvedBy', label: 'Approved By', type: 'text', list: true, listHidden: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true, min: 1, list: true },
    { name: 'recoveryStart', label: 'Recovery Start', type: 'date', required: true, list: true },
    { name: 'monthlyDeduction', label: 'Monthly Deduction', type: 'money', required: true, min: 1, list: true },
    { name: 'paymentMode', label: 'Payment Mode', type: 'select', options: PAYMENT_MODES, list: true, listHidden: true },
    { name: 'installments', label: 'Installments', type: 'number', readOnly: true, formHidden: true, list: true },
    { name: 'completed', label: 'Completed', type: 'number', virtual: true, list: true },
    { name: 'recovered', label: 'Recovered', type: 'money', virtual: true, list: true },
    { name: 'outstanding', label: 'Outstanding', type: 'money', virtual: true, list: true },
    { name: 'expectedClosure', label: 'Expected Closure', type: 'date', virtual: true, list: true },
    { name: 'lastDeduction', label: 'Last Deduction', type: 'date', virtual: true, list: true, listHidden: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ ACTIVE: 'Active', CLOSED: 'Closed' }), readOnly: true, formHidden: true, list: true },
  ],
};

// ───────────────────────────── Employees ─────────────────────────────

export const employees: ResourceDef = {
  key: 'employees',
  model: 'employee',
  module: 'employees',
  label: 'Employee',
  labelPlural: 'Employees',
  titleField: 'name',
  lookupExtra: 'employeeCode',
  steps: ['Personal', 'Employment', 'Financial'],
  searchFields: ['name', 'employeeCode', 'uniqueId', 'phone', 'email', 'designation'],
  dateField: 'dateOfJoining',
  branchField: 'branchId',
  hasInactive: true,
  bulkUpload: true,
  autoCodes: { employeeCode: 'EMP' },
  defaultSort: { field: 'name', dir: 'asc' },
  kpis: [
    { key: 'total', label: 'Total', type: 'count', color: 'blue' },
    { key: 'active', label: 'Active', type: 'count', where: { isActive: true }, color: 'green' },
    { key: 'inactive', label: 'Inactive', type: 'count', where: { isActive: false }, color: 'red' },
  ],
  filters: [
    { name: 'salaryType', label: 'Salary Type', type: 'select', options: SALARY_TYPES },
    { name: 'branchId', label: 'Branch', type: 'ref', ref: { resource: 'branches' } },
    { name: 'designation', label: 'Designation', type: 'select', master: 'DESIGNATION' },
    { name: 'department', label: 'Department', type: 'select', master: 'DEPARTMENT' },
  ],
  fields: [
    { name: 'uniqueId', label: 'Unique ID', type: 'text', readOnly: true, formHidden: true, list: true },
    { name: 'employeeCode', label: 'Employee ID', type: 'text', step: 1, list: true, help: 'Blank = auto' },
    { name: 'name', label: 'Name', type: 'text', required: true, step: 0, list: true },
    { name: 'dob', label: 'Date of Birth', type: 'date', required: true, step: 0, list: true },
    { name: 'phone', label: 'Phone', type: 'phone', required: true, step: 0, list: true },
    { name: 'secondaryMobile', label: 'Secondary Mobile', type: 'phone', step: 0 },
    { name: 'email', label: 'Email', type: 'email', step: 0, list: true, listHidden: true },
    { name: 'gender', label: 'Gender', type: 'select', required: true, options: GENDERS, step: 0 },
    { name: 'qualification', label: 'Qualification', type: 'text', step: 0 },
    { name: 'degree', label: 'Degree', type: 'text', step: 0 },
    { name: 'emergencyContact', label: 'Emergency Contact', type: 'phone', step: 0 },
    { name: 'spouseName', label: 'Spouse Name', type: 'text', step: 0, section: 'Family' },
    { name: 'fatherName', label: 'Father Name', type: 'text', step: 0, section: 'Family' },
    { name: 'motherName', label: 'Mother Name', type: 'text', step: 0, section: 'Family' },
    { name: 'bloodGroup', label: 'Blood Group', type: 'select', options: BLOOD_GROUPS, step: 0, section: 'Family' },
    { name: 'address', label: 'Address', type: 'textarea', step: 0, section: 'Address', span: 16 },
    { name: 'country', label: 'Country', type: 'text', step: 0, section: 'Address' },
    { name: 'state', label: 'State', type: 'text', step: 0, section: 'Address' },
    { name: 'city', label: 'City', type: 'text', step: 0, section: 'Address' },
    { name: 'aadhaarNo', label: 'Aadhaar', type: 'text', step: 0, section: 'Address' },
    { name: 'dateOfJoining', label: 'Date of Joining', type: 'date', step: 1, list: true },
    { name: 'experience', label: 'Experience (yrs)', type: 'number', virtual: true, list: true },
    { name: 'branchId', label: 'Branch', type: 'ref', ref: { resource: 'branches' }, step: 1, list: true },
    { name: 'department', label: 'Department', type: 'select', master: 'DEPARTMENT', step: 1, list: true },
    { name: 'designation', label: 'Designation', type: 'select', master: 'DESIGNATION', step: 1, list: true },
    { name: 'category', label: 'Category', type: 'select', options: opts('Permanent', 'Contract', 'Trainee'), step: 1, list: true },
    { name: 'salaryType', label: 'Salary Type', type: 'select', options: SALARY_TYPES, step: 1 },
    { name: 'salary', label: 'Monthly Salary', type: 'money', min: 0, step: 2 },
    { name: 'bankName', label: 'Bank Name', type: 'text', step: 2, section: 'Bank' },
    { name: 'bankAccountNo', label: 'Account No', type: 'text', step: 2, section: 'Bank' },
    { name: 'bankIfsc', label: 'IFSC', type: 'text', step: 2, section: 'Bank' },
    { name: 'pfNo', label: 'PF No / UAN', type: 'text', step: 2, section: 'Statutory' },
    { name: 'esiNo', label: 'ESI No', type: 'text', step: 2, section: 'Statutory' },
    { name: 'relievedDate', label: 'Relieved Date', type: 'date', readOnly: true, formHidden: true },
    { name: 'isActive', label: 'Status', type: 'bool', readOnly: true, formHidden: true, list: true },
  ],
};

// ───────────────────────────── Payroll ─────────────────────────────

export const COMPONENT_METHODS = enumOpts({ FIXED: 'Fixed', FORMULA: 'Formula', ATTENDANCE_BASED: 'Attendance-based', TRIP_KM_BASED: 'Trip / KM-based', SLAB: 'Slab' });
export const COMPONENT_CATEGORIES = enumOpts({ EARNING: 'Earning', DEDUCTION: 'Deduction', EMPLOYER_CONTRIBUTION: 'Employer contribution' });

export const payrollComponents: ResourceDef = {
  key: 'payroll-components',
  model: 'payrollComponent',
  module: 'payroll.components',
  label: 'Payroll Component',
  labelPlural: 'Payroll Components',
  titleField: 'name',
  lookupExtra: 'code',
  searchFields: ['name', 'code', 'formula'],
  defaultSort: { field: 'sortOrder', dir: 'asc' },
  filters: [
    { name: 'category', label: 'Category', type: 'select', options: COMPONENT_CATEGORIES },
    { name: 'method', label: 'Method', type: 'select', options: COMPONENT_METHODS },
  ],
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true, list: true },
    { name: 'code', label: 'Code', type: 'text', required: true, list: true, help: 'UPPER_CASE; usable as a variable in later formulas' },
    { name: 'category', label: 'Category', type: 'select', required: true, options: COMPONENT_CATEGORIES, list: true },
    { name: 'method', label: 'Method', type: 'select', required: true, options: COMPONENT_METHODS, list: true },
    { name: 'amount', label: 'Amount / Rate', type: 'money', min: 0, list: true, help: 'Fixed: monthly amount · Attendance-based: monthly amount (blank = monthly basic) · Trip/KM: rate per trip or km' },
    { name: 'formula', label: 'Formula / Basis', type: 'text', list: true, span: 16, help: 'Formula: e.g. round(min(BASIC + DA, 15000) * 0.12) · Trip/KM: TRIPS or KM · Slab: the value slabs apply to (e.g. GROSS)' },
    {
      name: 'slabs', label: 'Slabs', type: 'children', json: true, span: 24, showIf: { field: 'method', equals: 'SLAB' },
      fields: [
        { name: 'from', label: 'From', type: 'number', required: true },
        { name: 'to', label: 'To (blank = no limit)', type: 'number' },
        { name: 'amount', label: 'Amount', type: 'number' },
        { name: 'pct', label: 'or % of base', type: 'number' },
      ],
    },
    { name: 'sortOrder', label: 'Order', type: 'number', list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};

export const payrollTemplates: ResourceDef = {
  key: 'payroll-templates',
  model: 'payrollTemplate',
  module: 'payroll.templates',
  label: 'Payroll Template',
  labelPlural: 'Payroll Templates',
  titleField: 'name',
  searchFields: ['name'],
  defaultSort: { field: 'name', dir: 'asc' },
  filters: [{ name: 'forCategory', label: 'For', type: 'select', options: PERSON_CATEGORIES }],
  fields: [
    { name: 'name', label: 'Template Name', type: 'text', required: true, list: true },
    { name: 'forCategory', label: 'For', type: 'select', required: true, options: PERSON_CATEGORIES, list: true },
    { name: 'dailyRateBasis', label: 'Daily Rate Basis', type: 'select', required: true, options: enumOpts({ DAYS_22: '22 days', DAYS_26: '26 days', ACTUAL_WORKING_DAYS: 'Actual working days' }), list: true },
    { name: 'cycleStartDay', label: 'Payroll Cycle Start Day', type: 'number', min: 1, max: 28, list: true, help: '1 = calendar month; 26 = 26th of previous month to 25th' },
    { name: 'holidayPaid', label: 'Holiday Pay', type: 'bool', list: true },
    { name: 'componentIds', label: 'Components', type: 'multiref', required: true, ref: { resource: 'payroll-components' }, span: 24 },
    { name: 'componentNames', label: 'Components', type: 'text', virtual: true, list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};

export const salaryAssignments: ResourceDef = {
  key: 'salary-assignments',
  model: 'salaryAssignment',
  module: 'payroll.run',
  label: 'Salary Assignment',
  labelPlural: 'Salary Template Assignments',
  titleField: 'category',
  searchFields: [],
  bulkUpload: true,
  defaultSort: { field: 'effectiveFrom', dir: 'desc' },
  filters: [
    { name: 'category', label: 'Category', type: 'select', options: PERSON_CATEGORIES },
    { name: 'templateId', label: 'Template', type: 'ref', ref: { resource: 'payroll-templates' } },
  ],
  fields: [
    { name: 'category', label: 'Category', type: 'select', required: true, options: PERSON_CATEGORIES, list: true },
    { name: 'driverId', label: 'Driver', type: 'ref', ref: { resource: 'drivers' }, list: true, showIf: { field: 'category', equals: 'DRIVER' } },
    { name: 'employeeId', label: 'Employee', type: 'ref', ref: { resource: 'employees' }, list: true, showIf: { field: 'category', equals: 'EMPLOYEE' } },
    { name: 'supervisorId', label: 'Supervisor', type: 'ref', ref: { resource: 'supervisors' }, list: true, showIf: { field: 'category', equals: 'SUPERVISOR' } },
    { name: 'templateId', label: 'Template', type: 'ref', required: true, ref: { resource: 'payroll-templates' }, list: true },
    { name: 'basicMonthly', label: 'Monthly Basic', type: 'money', required: true, min: 0, list: true },
    { name: 'effectiveFrom', label: 'Effective From', type: 'date', required: true, list: true },
  ],
};

export const payslips: ResourceDef = {
  key: 'payslips',
  model: 'payslip',
  module: 'payroll.run',
  label: 'Payslip',
  labelPlural: 'Payslips',
  titleField: 'payslipNo',
  searchFields: ['payslipNo'],
  dateField: 'periodEnd',
  defaultSort: { field: 'periodEnd', dir: 'desc' },
  kpis: [
    { key: 'count', label: 'Payslips', type: 'count', color: 'blue' },
    { key: 'gross', label: 'Gross', type: 'sum', field: 'grossEarnings', format: 'money', color: 'purple' },
    { key: 'ded', label: 'Deductions', type: 'sum', field: 'totalDeductions', format: 'money', color: 'red' },
    { key: 'net', label: 'Net Pay', type: 'sum', field: 'netPay', format: 'money', color: 'green' },
  ],
  filters: [
    { name: 'category', label: 'Category', type: 'select', options: PERSON_CATEGORIES },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ GENERATED: 'Generated', PAID: 'Paid' }) },
  ],
  fields: [
    { name: 'payslipNo', label: 'Payslip No', type: 'text', readOnly: true, list: true },
    { name: 'category', label: 'Category', type: 'select', options: PERSON_CATEGORIES, readOnly: true, list: true },
    { name: 'personName', label: 'Name', type: 'text', virtual: true, list: true },
    { name: 'periodStart', label: 'From', type: 'date', readOnly: true, list: true },
    { name: 'periodEnd', label: 'To', type: 'date', readOnly: true, list: true },
    { name: 'workingDays', label: 'Working Days', type: 'number', readOnly: true, list: true },
    { name: 'presentDays', label: 'Paid Days', type: 'number', readOnly: true, list: true },
    { name: 'tripCount', label: 'Trips', type: 'number', readOnly: true, list: true, listHidden: true },
    { name: 'grossEarnings', label: 'Gross', type: 'money', readOnly: true, list: true },
    { name: 'totalDeductions', label: 'Deductions', type: 'money', readOnly: true, list: true },
    { name: 'netPay', label: 'Net Pay', type: 'money', readOnly: true, list: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ DRAFT: 'Draft', GENERATED: 'Generated', PAID: 'Paid' }), readOnly: true, list: true },
  ],
};
