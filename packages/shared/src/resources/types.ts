/**
 * Resource definitions: ONE field list drives
 *   - the web form (FormWizard), list columns (ListPage), filters, KPI tiles
 *   - API validation (zod, see validation.ts)
 *   - Excel template / import / export
 * Field `name` = Prisma column name.
 */

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'money'
  | 'date'
  | 'datetime'
  | 'bool'
  | 'select'
  | 'ref'
  | 'multiref'
  | 'email'
  | 'phone'
  | 'vehicleNo'
  | 'password'
  | 'children';

export interface Option {
  value: string;
  label: string;
}

export interface RefSpec {
  /** resource key whose /lookup endpoint provides options */
  resource: string;
  /** relation name on this model; default = field name minus "Id" */
  relation?: string;
  /** field of the related row to display; default from that resource's titleField */
  display?: string;
  /** narrow options by other form values: { lookupParam: formField }, e.g. { siteId: 'siteId' } */
  filterBy?: Record<string, string>;
}

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** wizard step index (0-based) */
  step?: number;
  /** sub-heading inside a step */
  section?: string;
  options?: Option[];
  /** MasterValue group for admin-editable dropdowns */
  master?: string;
  ref?: RefSpec;
  /** children rows (type 'children') */
  fields?: FieldDef[];
  /** children stored in a Json column instead of a child relation */
  json?: boolean;
  /** show in list table (default false); number = default column order */
  list?: boolean;
  /** hidden by default in table settings but available */
  listHidden?: boolean;
  /** colour-code as expiry date in lists */
  expiry?: boolean;
  /** include in Excel import template (default: true for non-children, non-password) */
  importable?: boolean;
  /** cannot be set by client (server computes) */
  readOnly?: boolean;
  /** omit from form */
  formHidden?: boolean;
  /** not a DB column — computed by the API's decorate() hook (e.g. vehicle age). Implies readOnly. */
  virtual?: boolean;
  /** column can be sorted server-side (default true for non-virtual scalar fields) */
  sortable?: boolean;
  min?: number;
  max?: number;
  placeholder?: string;
  help?: string;
  /** grid span in form (24 = full width), default 8 */
  span?: number;
  /** shown only when another field has a value, e.g. financierName when isFinanced */
  showIf?: { field: string; equals: unknown };
}

/** sumDiff = Σfield − Σminus (e.g. remaining amount = cost − paid) */
export type KpiType = 'count' | 'expiring' | 'sum' | 'sumDiff';
export interface KpiDef {
  key: string;
  label: string;
  type: KpiType;
  /** field for expiring / sum */
  field?: string;
  /** subtracted field for sumDiff */
  minus?: string;
  /** additional Prisma where (JSON-safe) */
  where?: Record<string, unknown>;
  /** for expiring: days ahead (includes already expired) */
  days?: number;
  format?: 'number' | 'money' | 'litres';
  color?: 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'cyan' | 'gold' | 'magenta';
  /** clicking the tile applies this filter to the list */
  filter?: Record<string, unknown>;
}

export interface FilterDef {
  name: string;
  label: string;
  type: 'select' | 'ref' | 'bool';
  options?: Option[];
  ref?: RefSpec;
  master?: string;
}

export interface ResourceDef {
  key: string; // url segment: /api/v1/r/<key>
  model: string; // Prisma delegate name, e.g. "vehicle"
  module: string; // permission module key
  label: string; // singular
  labelPlural: string;
  titleField: string;
  /** extra field(s) appended in lookups, e.g. code */
  lookupExtra?: string;
  fields: FieldDef[];
  steps?: string[];
  searchFields: string[];
  dateField?: string; // used by date range filter
  siteField?: string; // used by site filter + data scoping
  branchField?: string; // used by branch scoping
  hasInactive?: boolean; // isActive/inactiveDate/inactiveReason columns
  kpis?: KpiDef[];
  filters?: FilterDef[];
  bulkUpload?: boolean;
  defaultSort?: { field: string; dir: 'asc' | 'desc' };
  /** fields generated server-side when blank (e.g. driverCode) */
  autoCodes?: Record<string, string>; // field -> sequence prefix
  /** the companyId column does not exist on this model (child tables) */
  noCompany?: boolean;
}

export const opts = (...values: string[]): Option[] =>
  values.map((v) => ({ value: v, label: v }));

export const enumOpts = (pairs: Record<string, string>): Option[] =>
  Object.entries(pairs).map(([value, label]) => ({ value, label }));
