import { enumOpts, opts, ResourceDef } from './types';
import { PAYMENT_STATUS } from './ops';
import { PAYMENT_MODES } from './finance';

export const TYRE_STATUS = enumOpts({ IN_STOCK: 'In Stock', DISTRIBUTED: 'Distributed', IN_USE: 'In Use', AT_RETREAD: 'At Retread', RETREADED: 'Retreaded', SCRAPPED: 'Scrapped' });
export const TYRE_POSITIONS = enumOpts({ FL: 'Front Left', FR: 'Front Right', RLO: 'Rear Left Outer', RLI: 'Rear Left Inner', RRI: 'Rear Right Inner', RRO: 'Rear Right Outer', STEPNEY: 'Stepney' });
export const TYRE_CONDITIONS = enumOpts({ GOOD: 'Good', FAIR: 'Fair', POOR: 'Poor', CRITICAL: 'Critical' });
export const SCOPE_LEVELS = enumOpts({ BRANCH: 'Branch', ZONE: 'Zone', SITE: 'Site', ROUTE: 'Route' });
export const SEVERITIES = enumOpts({ LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' });
export const VENDOR_TYPES = enumOpts({ WORKSHOP: 'Workshop', TYRE: 'Tyre dealer', RETREAD: 'Retreader', BATTERY: 'Battery dealer', SPARES: 'Spares', OTHER: 'Other' });
export const JOB_STATUS = enumOpts({ OPEN: 'Open', IN_PROGRESS: 'In Progress', COMPLETED: 'Completed', CLOSED: 'Closed' });

/** Wheel positions for a vehicle given its wheel count (axle diagram) */
export function positionsFor(noOfWheels?: number | null): string[] {
  return (noOfWheels ?? 6) >= 6 ? ['FL', 'FR', 'RLO', 'RLI', 'RRI', 'RRO', 'STEPNEY'] : ['FL', 'FR', 'RLO', 'RRO', 'STEPNEY'];
}

const lineItems = (label: string) => ({
  name: 'items', label, type: 'children' as const, span: 24,
  fields: [
    { name: 'itemType', label: 'Type', type: 'select' as const, required: true, options: opts('PART', 'SERVICE', 'LABOUR') },
    { name: 'description', label: 'Part / Service', type: 'text' as const, required: true },
    { name: 'qty', label: 'Qty', type: 'number' as const, required: true, min: 0.01 },
    { name: 'rate', label: 'Rate (₹)', type: 'number' as const, required: true, min: 0 },
  ],
});

// ───────────────────────────── Vendors ─────────────────────────────

export const vendors: ResourceDef = {
  key: 'vendors',
  model: 'vendor',
  module: 'vendors',
  label: 'Vendor',
  labelPlural: 'Vendors & Workshops',
  titleField: 'name',
  lookupExtra: 'vendorType',
  searchFields: ['name', 'phone', 'gstin', 'address'],
  bulkUpload: true,
  defaultSort: { field: 'name', dir: 'asc' },
  filters: [{ name: 'vendorType', label: 'Type', type: 'select', options: VENDOR_TYPES }],
  kpis: [{ key: 'total', label: 'Vendors', type: 'count', where: { isActive: true }, color: 'blue' }],
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true, list: true },
    { name: 'vendorType', label: 'Type', type: 'select', required: true, options: VENDOR_TYPES, list: true },
    { name: 'gstin', label: 'GSTIN', type: 'text', list: true },
    { name: 'phone', label: 'Phone', type: 'phone', list: true },
    { name: 'email', label: 'Email', type: 'email', list: true, listHidden: true },
    { name: 'address', label: 'Address', type: 'textarea', list: true, span: 16 },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};

// ───────────────────────────── Tyres ─────────────────────────────

export const tyreItems: ResourceDef = {
  key: 'tyre-items',
  model: 'tyreItem',
  module: 'tyres',
  label: 'Tyre Item',
  labelPlural: 'Tyre Inventory Items',
  titleField: 'brand',
  lookupExtra: 'size',
  searchFields: ['brand', 'size', 'model', 'pattern'],
  defaultSort: { field: 'brand', dir: 'asc' },
  fields: [
    { name: 'brand', label: 'Brand', type: 'select', required: true, options: opts('MRF', 'Apollo', 'JK Tyre', 'CEAT', 'Bridgestone', 'Michelin', 'TVS'), list: true },
    { name: 'size', label: 'Size', type: 'text', required: true, placeholder: '295/80 R22.5', list: true },
    { name: 'model', label: 'Model', type: 'text', list: true },
    { name: 'pattern', label: 'Pattern', type: 'text', list: true },
  ],
};

export const tyres: ResourceDef = {
  key: 'tyres',
  model: 'tyre',
  module: 'tyres',
  label: 'Tyre',
  labelPlural: 'Tyre Purchases',
  titleField: 'tyreNumber',
  lookupExtra: 'tyreUid',
  searchFields: ['tyreUid', 'tyreNumber', 'invoiceNo'],
  dateField: 'purchaseDate',
  bulkUpload: true,
  autoCodes: { tyreUid: 'TYR' },
  defaultSort: { field: 'purchaseDate', dir: 'desc' },
  kpis: [
    { key: 'total', label: 'Total Tyres', type: 'count', where: { status: { not: 'SCRAPPED' } }, color: 'blue' },
    { key: 'inUse', label: 'In Use', type: 'count', where: { status: 'IN_USE' }, color: 'green', filter: { status: 'IN_USE' } },
    { key: 'stock', label: 'In Stock', type: 'count', where: { status: { in: ['IN_STOCK', 'DISTRIBUTED', 'RETREADED'] } }, color: 'cyan', filter: { status: 'IN_STOCK' } },
    { key: 'retread', label: 'At Retread', type: 'count', where: { status: 'AT_RETREAD' }, color: 'orange', filter: { status: 'AT_RETREAD' } },
    { key: 'scrap', label: 'Scrapped', type: 'count', where: { status: 'SCRAPPED' }, color: 'red', filter: { status: 'SCRAPPED' } },
    { key: 'value', label: 'Purchase Value', type: 'sum', field: 'price', format: 'money', color: 'purple' },
    { key: 'pending', label: 'Pending to Vendors', type: 'sumDiff', field: 'price', minus: 'paidAmount', format: 'money', color: 'magenta' },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: TYRE_STATUS },
    { name: 'itemId', label: 'Item', type: 'ref', ref: { resource: 'tyre-items' } },
    { name: 'vendorId', label: 'Vendor', type: 'ref', ref: { resource: 'vendors' } },
  ],
  fields: [
    { name: 'tyreUid', label: 'Tyre ID', type: 'text', list: true, help: 'Blank = auto' },
    { name: 'tyreNumber', label: 'Tyre Number (serial)', type: 'text', required: true, list: true },
    { name: 'itemId', label: 'Inventory Item (brand / size)', type: 'ref', required: true, ref: { resource: 'tyre-items' }, list: true },
    { name: 'purchaseDate', label: 'Purchase Date', type: 'date', required: true, list: true },
    { name: 'vendorId', label: 'Vendor', type: 'ref', ref: { resource: 'vendors', filterBy: {} }, list: true },
    { name: 'invoiceNo', label: 'Invoice', type: 'text', list: true },
    { name: 'price', label: 'Price', type: 'money', required: true, min: 0, list: true },
    { name: 'paidAmount', label: 'Paid', type: 'money', min: 0, list: true, listHidden: true },
    { name: 'targetKm', label: 'Target KM', type: 'number', min: 0, list: true },
    { name: 'treadMm', label: 'Tread (mm)', type: 'number', min: 0, max: 30, list: true },
    { name: 'status', label: 'Status', type: 'select', options: TYRE_STATUS, readOnly: true, formHidden: true, list: true },
    { name: 'currentVehicle', label: 'Vehicle', type: 'text', virtual: true, list: true },
    { name: 'currentPosition', label: 'Position', type: 'select', options: TYRE_POSITIONS, readOnly: true, formHidden: true, list: true },
    { name: 'location', label: 'Location', type: 'text', virtual: true, list: true, listHidden: true },
    { name: 'runningKm', label: 'Running KM', type: 'number', virtual: true, list: true },
    { name: 'costPerKm', label: '₹ / KM', type: 'number', virtual: true, list: true, listHidden: true },
    { name: 'retreadCount', label: 'Retreads', type: 'number', readOnly: true, formHidden: true, list: true, listHidden: true },
  ],
};

export const tyreDistributions: ResourceDef = {
  key: 'tyre-distributions',
  model: 'tyreDistribution',
  module: 'tyres.distribution',
  label: 'Tyre Distribution',
  labelPlural: 'Tyre Distribution',
  titleField: 'handoverTo',
  searchFields: ['handoverBy', 'handoverTo', 'reason', 'batchRef'],
  dateField: 'handoverDate',
  defaultSort: { field: 'handoverDate', dir: 'desc' },
  filters: [{ name: 'level', label: 'Level', type: 'select', options: SCOPE_LEVELS }],
  fields: [
    { name: 'tyreId', label: 'Tyre', type: 'ref', required: true, ref: { resource: 'tyres' }, list: true },
    { name: 'level', label: 'Level', type: 'select', required: true, options: SCOPE_LEVELS, list: true },
    { name: 'targetId', label: 'Zone / Site / Route', type: 'text', required: true, help: 'Pick on the Distribution page' },
    { name: 'targetName', label: 'Distributed To', type: 'text', virtual: true, list: true },
    { name: 'handoverDate', label: 'Handover Date', type: 'date', required: true, list: true },
    { name: 'handoverBy', label: 'Handover By', type: 'text', list: true },
    { name: 'handoverTo', label: 'Handover To', type: 'text', list: true },
    { name: 'reason', label: 'Reason', type: 'text', list: true },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 16 },
    { name: 'batchRef', label: 'Batch', type: 'text', readOnly: true, formHidden: true, list: true, listHidden: true },
  ],
};

export const tyreAllocations: ResourceDef = {
  key: 'tyre-allocations',
  model: 'tyreAllocation',
  module: 'tyres.allocation',
  label: 'Tyre Allocation',
  labelPlural: 'Tyre Allocation',
  titleField: 'position',
  searchFields: ['notes', 'removalReason'],
  dateField: 'allotDate',
  defaultSort: { field: 'allotDate', dir: 'desc' },
  filters: [
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
    { name: 'position', label: 'Position', type: 'select', options: TYRE_POSITIONS },
  ],
  fields: [
    { name: 'tyreId', label: 'Tyre', type: 'ref', required: true, ref: { resource: 'tyres' }, list: true },
    { name: 'allotDate', label: 'Allotment Date', type: 'date', required: true, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', required: true, ref: { resource: 'vehicles' }, list: true },
    { name: 'position', label: 'Position', type: 'select', required: true, options: TYRE_POSITIONS, list: true },
    { name: 'fitmentKm', label: 'Fitment KM (odometer)', type: 'number', required: true, min: 0, list: true },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 16, list: true, listHidden: true },
    { name: 'removedAt', label: 'Removed On', type: 'date', readOnly: true, formHidden: true, list: true },
    { name: 'removalKm', label: 'Removal KM', type: 'number', readOnly: true, formHidden: true, list: true, listHidden: true },
    { name: 'removalReason', label: 'Removal Reason', type: 'text', readOnly: true, formHidden: true, list: true },
    { name: 'kmRun', label: 'KM Run', type: 'number', virtual: true, list: true },
  ],
};

export const tyreInspections: ResourceDef = {
  key: 'tyre-inspections',
  model: 'tyreInspection',
  module: 'tyres.status',
  label: 'Tyre Inspection',
  labelPlural: 'Tyre Inspections',
  titleField: 'condition',
  searchFields: ['remarks'],
  dateField: 'inspectDate',
  bulkUpload: true,
  defaultSort: { field: 'inspectDate', dir: 'desc' },
  filters: [
    { name: 'condition', label: 'Condition', type: 'select', options: TYRE_CONDITIONS },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
  ],
  fields: [
    { name: 'tyreId', label: 'Tyre', type: 'ref', required: true, ref: { resource: 'tyres' }, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' }, list: true },
    { name: 'inspectDate', label: 'Date', type: 'date', required: true, list: true },
    { name: 'odometer', label: 'Odometer', type: 'number', min: 0, list: true },
    { name: 'treadMm', label: 'Tread (mm)', type: 'number', min: 0, max: 30, list: true },
    { name: 'pressurePsi', label: 'Pressure (PSI)', type: 'number', min: 0, max: 200, list: true },
    { name: 'condition', label: 'Condition', type: 'select', required: true, options: TYRE_CONDITIONS, list: true },
    { name: 'cost', label: 'Cost', type: 'money', min: 0, list: true },
    { name: 'remarks', label: 'Remarks', type: 'textarea', span: 16, list: true },
  ],
};

export const tyreRetreads: ResourceDef = {
  key: 'tyre-retreads',
  model: 'tyreRetread',
  module: 'tyres.retread',
  label: 'Retread',
  labelPlural: 'Tyre Retreading',
  titleField: 'status',
  searchFields: [],
  dateField: 'sentDate',
  defaultSort: { field: 'sentDate', dir: 'desc' },
  kpis: [
    { key: 'sent', label: 'At Retreader', type: 'count', where: { status: 'SENT' }, color: 'orange', filter: { status: 'SENT' } },
    { key: 'rec', label: 'Received', type: 'count', where: { status: 'RECEIVED' }, color: 'green', filter: { status: 'RECEIVED' } },
    { key: 'cost', label: 'Retread Cost', type: 'sum', field: 'cost', format: 'money', color: 'purple' },
  ],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: enumOpts({ SENT: 'Sent', RECEIVED: 'Received', REJECTED: 'Rejected' }) }],
  fields: [
    { name: 'tyreId', label: 'Tyre', type: 'ref', required: true, ref: { resource: 'tyres' }, list: true },
    { name: 'vehicleId', label: 'Removed from Vehicle', type: 'ref', ref: { resource: 'vehicles' }, list: true },
    { name: 'sentDate', label: 'Sent Date', type: 'date', required: true, list: true },
    { name: 'vendorId', label: 'Retread Company', type: 'ref', ref: { resource: 'vendors' }, list: true },
    { name: 'status', label: 'Status', type: 'select', required: true, options: enumOpts({ SENT: 'Sent', RECEIVED: 'Received', REJECTED: 'Rejected' }), list: true },
    { name: 'receivedDate', label: 'Received Date', type: 'date', list: true },
    { name: 'cost', label: 'Cost', type: 'money', min: 0, list: true },
    { name: 'newTreadMm', label: 'New Tread (mm)', type: 'number', min: 0, max: 30, list: true },
  ],
};

export const tyreScraps: ResourceDef = {
  key: 'tyre-scraps',
  model: 'tyreScrap',
  module: 'tyres.scrap',
  label: 'Tyre Scrap',
  labelPlural: 'Tyre Scrap',
  titleField: 'notes',
  searchFields: ['notes'],
  dateField: 'scrapDate',
  defaultSort: { field: 'scrapDate', dir: 'desc' },
  kpis: [
    { key: 'count', label: 'Scrapped Tyres', type: 'count', color: 'red' },
    { key: 'km', label: 'Total Run KM', type: 'sum', field: 'runKm', color: 'blue' },
    { key: 'value', label: 'Scrap Value Recovered', type: 'sum', field: 'scrapValue', format: 'money', color: 'green' },
  ],
  fields: [
    { name: 'scrapDate', label: 'Scrap Date', type: 'date', required: true, list: true },
    { name: 'tyreId', label: 'Tyre', type: 'ref', required: true, ref: { resource: 'tyres' }, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' }, list: true },
    { name: 'runKm', label: 'Run KM', type: 'number', min: 0, list: true, help: 'Blank = tyre running KM' },
    { name: 'scrapKm', label: 'Scrap KM (odometer)', type: 'number', min: 0, list: true },
    { name: 'scrapValue', label: 'Scrap Value', type: 'money', min: 0, list: true },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 16, list: true },
  ],
};

// ───────────────────────────── Maintenance ─────────────────────────────

export const maintenanceBills: ResourceDef = {
  key: 'maintenance-bills',
  model: 'maintenanceBill',
  module: 'maintenance.bills',
  label: 'Maintenance Bill',
  labelPlural: 'Maintenance Entries',
  titleField: 'billNo',
  searchFields: ['billNo', 'workshop', 'remarks', 'txnRef'],
  dateField: 'entryDate',
  bulkUpload: false,
  defaultSort: { field: 'entryDate', dir: 'desc' },
  kpis: [
    { key: 'total', label: 'Total Cost', type: 'sum', field: 'total', format: 'money', color: 'blue' },
    { key: 'prev', label: 'Preventive', type: 'sum', field: 'total', where: { kind: 'PREVENTIVE' }, format: 'money', color: 'green', filter: { kind: 'PREVENTIVE' } },
    { key: 'corr', label: 'Corrective', type: 'sum', field: 'total', where: { kind: 'CORRECTIVE' }, format: 'money', color: 'orange', filter: { kind: 'CORRECTIVE' } },
    { key: 'due', label: 'Balance Due', type: 'sum', field: 'balanceDue', format: 'money', color: 'red', filter: { paymentStatus: 'UNPAID' } },
  ],
  filters: [
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
    { name: 'vendorId', label: 'Vendor', type: 'ref', ref: { resource: 'vendors' } },
    { name: 'kind', label: 'Type', type: 'select', options: enumOpts({ PREVENTIVE: 'Preventive', CORRECTIVE: 'Corrective', ACCIDENT: 'Accident' }) },
    { name: 'paymentStatus', label: 'Payment Status', type: 'select', options: PAYMENT_STATUS },
  ],
  fields: [
    { name: 'entryDate', label: 'Date', type: 'date', required: true, list: true },
    { name: 'billNo', label: 'Bill No', type: 'text', list: true },
    { name: 'billDate', label: 'Bill Date', type: 'date', list: true, listHidden: true },
    { name: 'vendorId', label: 'Vendor', type: 'ref', required: true, ref: { resource: 'vendors' }, list: true },
    { name: 'workshop', label: 'Workshop', type: 'text', list: true, listHidden: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', required: true, ref: { resource: 'vehicles' }, list: true },
    { name: 'odometer', label: 'Odometer', type: 'number', min: 0, list: true },
    { name: 'kind', label: 'Maintenance Type', type: 'select', required: true, options: enumOpts({ PREVENTIVE: 'Preventive', CORRECTIVE: 'Corrective', ACCIDENT: 'Accident' }), list: true },
    lineItems('Bill line items'),
    { name: 'paymentType', label: 'Payment Type', type: 'select', required: true, options: [...PAYMENT_MODES, { value: 'Credit', label: 'Credit' }], list: true },
    { name: 'paidAmount', label: 'Paid', type: 'money', required: true, min: 0 },
    { name: 'txnDate', label: 'Txn Date', type: 'date' },
    { name: 'txnRef', label: 'Txn Ref', type: 'text' },
    { name: 'remarks', label: 'Remarks', type: 'textarea', span: 16 },
    { name: 'total', label: 'Total', type: 'money', readOnly: true, formHidden: true, list: true },
    { name: 'balanceDue', label: 'Balance Due', type: 'money', readOnly: true, formHidden: true, list: true },
    { name: 'paymentStatus', label: 'Payment Status', type: 'select', options: PAYMENT_STATUS, readOnly: true, formHidden: true, list: true },
  ],
};

export const pmRules: ResourceDef = {
  key: 'pm-rules',
  model: 'pmRule',
  module: 'maintenance.pm',
  label: 'PM Rule',
  labelPlural: 'Preventive Maintenance',
  titleField: 'service',
  searchFields: ['service'],
  bulkUpload: true,
  defaultSort: { field: 'nextDueKm', dir: 'asc' },
  kpis: [
    { key: 'total', label: 'Active Rules', type: 'count', where: { isActive: true }, color: 'blue' },
    { key: 'ok', label: 'OK', type: 'count', where: { isActive: true, status: 'OK' }, color: 'green', filter: { status: 'OK' } },
    { key: 'soon', label: 'Due Soon', type: 'count', where: { isActive: true, status: 'DUE_SOON' }, color: 'orange', filter: { status: 'DUE_SOON' } },
    { key: 'over', label: 'Overdue', type: 'count', where: { isActive: true, status: 'OVERDUE' }, color: 'red', filter: { status: 'OVERDUE' } },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ OK: 'OK', DUE_SOON: 'Due Soon', OVERDUE: 'Overdue' }) },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
  ],
  fields: [
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', required: true, ref: { resource: 'vehicles' }, list: true },
    { name: 'service', label: 'Service', type: 'select', required: true, options: opts('Engine oil change', 'Oil filter', 'Air filter', 'Greasing', 'Brake check', 'Clutch check', 'Coolant flush', 'Wheel alignment', 'AC service', 'Gearbox oil'), list: true },
    { name: 'intervalKm', label: 'Interval KM', type: 'number', min: 0, list: true },
    { name: 'intervalDays', label: 'Interval Days', type: 'number', min: 0, list: true },
    { name: 'lastServiceKm', label: 'Last Service KM', type: 'number', min: 0, list: true },
    { name: 'lastServiceDate', label: 'Last Service Date', type: 'date', list: true },
    { name: 'currentKm', label: 'Current KM', type: 'number', virtual: true, list: true },
    { name: 'nextDueKm', label: 'Next Due KM', type: 'number', readOnly: true, formHidden: true, list: true },
    { name: 'nextDueDate', label: 'Next Due Date', type: 'date', readOnly: true, formHidden: true, list: true, expiry: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ OK: 'OK', DUE_SOON: 'Due Soon', OVERDUE: 'Overdue' }), readOnly: true, formHidden: true, list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true, listHidden: true },
  ],
};

export const incidents: ResourceDef = {
  key: 'incidents',
  model: 'incident',
  module: 'maintenance.incidents',
  label: 'Incident',
  labelPlural: 'Predictive & Breakdown',
  titleField: 'issue',
  searchFields: ['issue', 'location'],
  dateField: 'reportedOn',
  defaultSort: { field: 'reportedOn', dir: 'desc' },
  kpis: [
    { key: 'open', label: 'Open', type: 'count', where: { status: { not: 'RESOLVED' } }, color: 'red', filter: { status: 'OPEN' } },
    { key: 'bd', label: 'Breakdowns', type: 'count', where: { nature: 'BREAKDOWN' }, color: 'orange', filter: { nature: 'BREAKDOWN' } },
    { key: 'pred', label: 'Predictive', type: 'count', where: { nature: 'PREDICTIVE' }, color: 'blue', filter: { nature: 'PREDICTIVE' } },
    { key: 'acc', label: 'Accidents', type: 'count', where: { nature: 'ACCIDENT' }, color: 'magenta', filter: { nature: 'ACCIDENT' } },
    { key: 'down', label: 'Downtime (hrs)', type: 'sum', field: 'downtimeHrs', color: 'purple' },
  ],
  filters: [
    { name: 'nature', label: 'Nature', type: 'select', options: enumOpts({ PREDICTIVE: 'Predictive', BREAKDOWN: 'Breakdown', ACCIDENT: 'Accident' }) },
    { name: 'severity', label: 'Severity', type: 'select', options: SEVERITIES },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ OPEN: 'Open', JOB_CARD: 'Job card raised', RESOLVED: 'Resolved' }) },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
  ],
  fields: [
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', required: true, ref: { resource: 'vehicles' }, list: true },
    { name: 'nature', label: 'Nature', type: 'select', required: true, options: enumOpts({ PREDICTIVE: 'Predictive', BREAKDOWN: 'Breakdown', ACCIDENT: 'Accident' }), list: true },
    { name: 'severity', label: 'Severity', type: 'select', required: true, options: SEVERITIES, list: true },
    { name: 'machineState', label: 'Machine State', type: 'select', options: enumOpts({ RUNNING: 'Running', STOPPED: 'Stopped', TOWED: 'Towed' }), list: true },
    { name: 'issue', label: 'Issue', type: 'textarea', required: true, list: true, span: 16 },
    { name: 'reportedOn', label: 'Reported On', type: 'datetime', required: true, list: true },
    { name: 'location', label: 'Location', type: 'text', list: true },
    { name: 'downtimeHrs', label: 'Downtime (hrs)', type: 'number', min: 0, list: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ OPEN: 'Open', JOB_CARD: 'Job card raised', RESOLVED: 'Resolved' }), list: true },
    { name: 'resolvedAt', label: 'Resolved At', type: 'datetime', list: true, listHidden: true },
  ],
};

export const jobCards: ResourceDef = {
  key: 'job-cards',
  model: 'jobCard',
  module: 'maintenance.jobcards',
  label: 'Job Card',
  labelPlural: 'Job Cards',
  titleField: 'jobCardNo',
  searchFields: ['jobCardNo', 'description', 'workshop'],
  dateField: 'startDate',
  autoCodes: { jobCardNo: 'JC' },
  defaultSort: { field: 'startDate', dir: 'desc' },
  kpis: [
    { key: 'open', label: 'Open', type: 'count', where: { status: 'OPEN' }, color: 'orange', filter: { status: 'OPEN' } },
    { key: 'prog', label: 'In Progress', type: 'count', where: { status: 'IN_PROGRESS' }, color: 'blue', filter: { status: 'IN_PROGRESS' } },
    { key: 'done', label: 'Completed', type: 'count', where: { status: 'COMPLETED' }, color: 'green', filter: { status: 'COMPLETED' } },
    { key: 'closed', label: 'Closed', type: 'count', where: { status: 'CLOSED' }, color: 'purple', filter: { status: 'CLOSED' } },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: JOB_STATUS },
    { name: 'source', label: 'Source', type: 'select', options: enumOpts({ PM: 'Preventive', BREAKDOWN: 'Breakdown', MANUAL: 'Manual' }) },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
  ],
  fields: [
    { name: 'jobCardNo', label: 'Job Card No', type: 'text', list: true, help: 'Blank = auto' },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', required: true, ref: { resource: 'vehicles' }, list: true },
    { name: 'source', label: 'Source', type: 'select', required: true, options: enumOpts({ PM: 'Preventive', BREAKDOWN: 'Breakdown', MANUAL: 'Manual' }), list: true },
    { name: 'pmRuleId', label: 'PM Rule', type: 'ref', ref: { resource: 'pm-rules' }, showIf: { field: 'source', equals: 'PM' } },
    { name: 'incidentId', label: 'Incident', type: 'ref', ref: { resource: 'incidents' }, showIf: { field: 'source', equals: 'BREAKDOWN' } },
    { name: 'description', label: 'Service / Issue', type: 'textarea', required: true, list: true, span: 16 },
    { name: 'startDate', label: 'Start Date', type: 'date', required: true, list: true },
    { name: 'endDate', label: 'End Date', type: 'date', list: true, listHidden: true },
    { name: 'odometer', label: 'Odometer', type: 'number', min: 0, list: true },
    { name: 'vendorId', label: 'Workshop / Vendor', type: 'ref', ref: { resource: 'vendors' }, list: true },
    { name: 'workshop', label: 'Workshop (in-house bay)', type: 'text' },
    lineItems('Parts & Labour'),
    { name: 'estimate', label: 'Estimate', type: 'money', virtual: true, list: true },
    { name: 'status', label: 'Status', type: 'select', options: JOB_STATUS, readOnly: true, formHidden: true, list: true },
  ],
};

export const warranties: ResourceDef = {
  key: 'warranties',
  model: 'warranty',
  module: 'maintenance.warranty',
  label: 'Warranty',
  labelPlural: 'Warranties',
  titleField: 'warrantyNo',
  searchFields: ['warrantyNo', 'provider', 'type'],
  dateField: 'endDate',
  bulkUpload: true,
  defaultSort: { field: 'endDate', dir: 'asc' },
  kpis: [
    { key: 'active', label: 'Active', type: 'count', where: { status: 'ACTIVE' }, color: 'green' },
    { key: 'exp', label: 'Expiring (60 days)', type: 'expiring', field: 'endDate', days: 60, where: { status: 'ACTIVE' }, color: 'orange' },
    { key: 'expired', label: 'Expired', type: 'count', where: { status: 'EXPIRED' }, color: 'red', filter: { status: 'EXPIRED' } },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ ACTIVE: 'Active', EXPIRED: 'Expired', VOID: 'Void' }) },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
  ],
  fields: [
    { name: 'warrantyNo', label: 'Warranty No', type: 'text', required: true, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', required: true, ref: { resource: 'vehicles' }, list: true },
    { name: 'type', label: 'Type', type: 'select', required: true, options: opts('Vehicle', 'Engine', 'Gearbox', 'AC', 'Body', 'Electrical', 'Other'), list: true },
    { name: 'provider', label: 'Provider', type: 'text', required: true, list: true },
    { name: 'startDate', label: 'Start', type: 'date', required: true, list: true },
    { name: 'endDate', label: 'End', type: 'date', required: true, list: true, expiry: true },
    { name: 'coverageKm', label: 'Coverage KM', type: 'number', min: 0, list: true },
    { name: 'claimsSummary', label: 'Claims', type: 'text', virtual: true, list: true },
    { name: 'status', label: 'Status', type: 'select', options: enumOpts({ ACTIVE: 'Active', EXPIRED: 'Expired', VOID: 'Void' }), list: true },
    {
      name: 'claims', label: 'Claims', type: 'children', span: 24,
      fields: [
        { name: 'claimNo', label: 'Claim No', type: 'text', required: true },
        { name: 'claimDate', label: 'Date', type: 'date', required: true },
        { name: 'description', label: 'Description', type: 'text' },
        { name: 'amount', label: 'Amount', type: 'number', required: true },
        { name: 'approvedAmount', label: 'Approved', type: 'number' },
        { name: 'status', label: 'Status', type: 'select', options: opts('SUBMITTED', 'APPROVED', 'REJECTED', 'SETTLED') },
      ],
    },
  ],
};

// ───────────────────────────── Battery ─────────────────────────────

export const BATTERY_STATUS = enumOpts({ IN_STOCK: 'In Stock', INSTALLED: 'Installed', UNDER_SERVICE: 'Under Service', REPLACED: 'Replaced', SCRAPPED: 'Scrapped' });

export const batteries: ResourceDef = {
  key: 'batteries',
  model: 'battery',
  module: 'battery',
  label: 'Battery',
  labelPlural: 'Batteries',
  titleField: 'serialNo',
  lookupExtra: 'brand',
  steps: ['Battery & Purchase', 'Warranty & Fitment'],
  searchFields: ['serialNo', 'brand', 'model', 'invoiceNo'],
  dateField: 'purchaseDate',
  siteField: 'siteId',
  hasInactive: true,
  bulkUpload: true,
  defaultSort: { field: 'purchaseDate', dir: 'desc' },
  kpis: [
    { key: 'installed', label: 'Installed', type: 'count', where: { status: 'INSTALLED' }, color: 'green', filter: { status: 'INSTALLED' } },
    { key: 'stock', label: 'In Stock', type: 'count', where: { status: 'IN_STOCK' }, color: 'cyan', filter: { status: 'IN_STOCK' } },
    { key: 'warranty', label: 'Warranty Expiring', type: 'expiring', field: 'warrantyEnd', days: 60, color: 'orange' },
    { key: 'service', label: 'Service Due', type: 'expiring', field: 'nextServiceDue', days: 7, color: 'red' },
    { key: 'value', label: 'Purchase Value', type: 'sum', field: 'total', format: 'money', color: 'purple' },
  ],
  filters: [
    { name: 'status', label: 'Battery Status', type: 'select', options: BATTERY_STATUS },
    { name: 'brand', label: 'Brand', type: 'select', options: opts('Exide', 'Amaron', 'SF Sonic', 'Tata Green', 'Luminous') },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' } },
    { name: 'paymentStatus', label: 'Payment', type: 'select', options: PAYMENT_STATUS },
  ],
  fields: [
    { name: 'brand', label: 'Brand', type: 'select', required: true, options: opts('Exide', 'Amaron', 'SF Sonic', 'Tata Green', 'Luminous'), step: 0, list: true },
    { name: 'model', label: 'Model', type: 'text', required: true, step: 0, list: true },
    { name: 'serialNo', label: 'Serial No', type: 'text', required: true, step: 0, list: true },
    { name: 'batteryType', label: 'Type', type: 'select', options: opts('Lead-acid', 'SMF', 'Lithium'), step: 0, list: true },
    { name: 'capacityAh', label: 'Capacity (Ah)', type: 'number', min: 0, step: 0 },
    { name: 'voltage', label: 'Voltage', type: 'number', min: 0, step: 0 },
    { name: 'colour', label: 'Colour', type: 'text', step: 0 },
    { name: 'purchaseDate', label: 'Purchase Date', type: 'date', required: true, step: 0, list: true },
    { name: 'vendorId', label: 'Vendor', type: 'ref', required: true, ref: { resource: 'vendors' }, step: 0, list: true },
    { name: 'invoiceNo', label: 'Invoice', type: 'text', required: true, step: 0, list: true },
    { name: 'cost', label: 'Cost', type: 'money', required: true, min: 0, step: 0, list: true },
    { name: 'gstAmount', label: 'GST', type: 'money', min: 0, step: 0, list: true },
    { name: 'warrantyMonths', label: 'Warranty Months', type: 'number', required: true, min: 0, step: 1, list: true },
    { name: 'warrantyStart', label: 'Warranty Start', type: 'date', required: true, step: 1 },
    { name: 'warrantyEnd', label: 'Warranty End', type: 'date', step: 1, list: true, expiry: true, help: 'Blank = start + months' },
    { name: 'installationDate', label: 'Installation Date', type: 'date', step: 1, list: true },
    { name: 'siteId', label: 'Site', type: 'ref', ref: { resource: 'sites' }, step: 1, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles', filterBy: { siteId: 'siteId' } }, step: 1, list: true },
    { name: 'odometer', label: 'Odometer at fitment', type: 'number', min: 0, step: 1, list: true, listHidden: true },
    { name: 'driverId', label: 'Driver', type: 'ref', ref: { resource: 'drivers', filterBy: { siteId: 'siteId' } }, step: 1 },
    { name: 'approvedBy', label: 'Approved By', type: 'text', step: 1 },
    { name: 'notes', label: 'Remarks', type: 'textarea', step: 1, span: 16, list: true, listHidden: true },
    { name: 'total', label: 'Total', type: 'money', readOnly: true, formHidden: true, list: true },
    { name: 'warrantyStatus', label: 'Warranty Status', type: 'text', virtual: true, list: true },
    { name: 'lastServiceDate', label: 'Last Service', type: 'date', readOnly: true, formHidden: true, list: true, listHidden: true },
    { name: 'nextServiceDue', label: 'Next Service Due', type: 'date', readOnly: true, formHidden: true, list: true, expiry: true },
    { name: 'status', label: 'Battery Status', type: 'select', options: BATTERY_STATUS, readOnly: true, formHidden: true, list: true },
    { name: 'paymentStatus', label: 'Payment Status', type: 'select', options: PAYMENT_STATUS, step: 0, list: true },
  ],
};

export const batteryServices: ResourceDef = {
  key: 'battery-services',
  model: 'batteryService',
  module: 'battery.service',
  label: 'Battery Service',
  labelPlural: 'Battery Service & Replacement',
  titleField: 'type',
  searchFields: ['details', 'doneBy'],
  dateField: 'serviceDate',
  defaultSort: { field: 'serviceDate', dir: 'desc' },
  kpis: [
    { key: 'count', label: 'Services', type: 'count', color: 'blue' },
    { key: 'repl', label: 'Replacements', type: 'count', where: { type: 'REPLACEMENT' }, color: 'orange', filter: { type: 'REPLACEMENT' } },
    { key: 'cost', label: 'Service Cost', type: 'sum', field: 'cost', format: 'money', color: 'purple' },
  ],
  filters: [{ name: 'type', label: 'Type', type: 'select', options: enumOpts({ SERVICE: 'Service', CHARGING: 'Charging', REPLACEMENT: 'Replacement', WARRANTY_CLAIM: 'Warranty claim' }) }],
  fields: [
    { name: 'batteryId', label: 'Battery (serial)', type: 'ref', required: true, ref: { resource: 'batteries' }, list: true },
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' }, list: true },
    { name: 'serviceDate', label: 'Date', type: 'date', required: true, list: true },
    { name: 'type', label: 'Type', type: 'select', required: true, options: enumOpts({ SERVICE: 'Service', CHARGING: 'Charging', REPLACEMENT: 'Replacement', WARRANTY_CLAIM: 'Warranty claim' }), list: true },
    { name: 'details', label: 'Details', type: 'textarea', list: true, span: 16 },
    { name: 'cost', label: 'Cost', type: 'money', min: 0, list: true },
    { name: 'doneBy', label: 'Done By', type: 'text', list: true },
  ],
};

// ───────────────────────────── GPS ─────────────────────────────

export const gpsVendors: ResourceDef = {
  key: 'gps-vendors',
  model: 'gpsVendor',
  module: 'gps.vendors',
  label: 'GPS Vendor',
  labelPlural: 'GPS Vendors',
  titleField: 'name',
  searchFields: ['name', 'sellerName', 'gstin'],
  defaultSort: { field: 'name', dir: 'asc' },
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true, list: true },
    { name: 'gstin', label: 'GST', type: 'text', list: true },
    { name: 'sellerName', label: 'Seller Name', type: 'text', list: true },
    { name: 'sellerPhone', label: 'Seller Phone', type: 'phone', list: true },
    { name: 'sellerEmail', label: 'Seller Email', type: 'email', list: true, listHidden: true },
    { name: 'sellerAddress', label: 'Seller Address', type: 'textarea', span: 16 },
    { name: 'startDate', label: 'Start Date', type: 'date', list: true },
    { name: 'adapterKey', label: 'Data Feed Adapter', type: 'select', options: enumOpts({ 'generic-json': 'Generic JSON push', simulator: 'Simulator (demo)', none: 'No feed' }), list: true, help: 'How positions reach Tharai Fleet — see docs/INTEGRATIONS.md' },
    { name: 'feedUrl', label: 'Push URL', type: 'text', virtual: true, list: true, listHidden: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};

export const gpsDevices: ResourceDef = {
  key: 'gps-devices',
  model: 'gpsDevice',
  module: 'gps',
  label: 'GPS Device',
  labelPlural: 'GPS Devices',
  titleField: 'imei',
  searchFields: ['imei', 'simNo', 'model'],
  bulkUpload: true,
  defaultSort: { field: 'lastSeenAt', dir: 'desc' },
  kpis: [
    { key: 'total', label: 'Total', type: 'count', where: { isActive: true }, color: 'blue' },
    { key: 'rental', label: 'Monthly Rental', type: 'sum', field: 'amount', where: { isActive: true, paymentType: 'MONTHLY' }, format: 'money', color: 'purple' },
    { key: 'plan', label: 'Plan Expiring (30 days)', type: 'expiring', field: 'planEnd', days: 30, where: { isActive: true }, color: 'orange' },
  ],
  filters: [{ name: 'vendorId', label: 'Vendor', type: 'ref', ref: { resource: 'gps-vendors' } }],
  fields: [
    { name: 'vehicleId', label: 'Vehicle', type: 'ref', ref: { resource: 'vehicles' }, list: true },
    { name: 'vendorId', label: 'Vendor', type: 'ref', required: true, ref: { resource: 'gps-vendors' }, list: true },
    { name: 'model', label: 'Model', type: 'text', list: true },
    { name: 'simNo', label: 'SIM', type: 'text', list: true },
    { name: 'imei', label: 'IMEI', type: 'text', required: true, list: true },
    { name: 'paymentType', label: 'Payment Type', type: 'select', required: true, options: enumOpts({ MONTHLY: 'Monthly', ONE_TIME: 'One-time' }), list: true, listHidden: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true, min: 0, list: true },
    { name: 'planStart', label: 'Plan Start', type: 'date', list: true, listHidden: true },
    { name: 'planEnd', label: 'Plan End', type: 'date', list: true, expiry: true },
    { name: 'installDate', label: 'Install Date', type: 'date', list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true, listHidden: true },
    { name: 'online', label: 'Status', type: 'text', virtual: true, list: true },
    { name: 'lastSeenAt', label: 'Live Data', type: 'datetime', readOnly: true, formHidden: true, list: true },
    { name: 'lastSpeed', label: 'Speed (km/h)', type: 'number', readOnly: true, formHidden: true, list: true },
  ],
};
