import { ResourceDef } from './types';

export const MASTER_GROUPS: Record<string, string> = {
  VEHICLE_TYPE: 'Vehicle Type',
  BRAND: 'Vehicle Brand',
  OWNERSHIP_TYPE: 'Ownership Type',
  OPERATION_TYPE: 'Operation Type',
  SHIFT: 'Shift Code',
  DEPARTMENT: 'Department',
  DESIGNATION: 'Designation',
};

export const users: ResourceDef = {
  key: 'users',
  model: 'user',
  module: 'users',
  label: 'User',
  labelPlural: 'Users',
  titleField: 'name',
  lookupExtra: 'email',
  searchFields: ['name', 'email', 'phone'],
  defaultSort: { field: 'name', dir: 'asc' },
  kpis: [
    { key: 'total', label: 'Total Users', type: 'count', color: 'blue' },
    { key: 'active', label: 'Active', type: 'count', where: { isActive: true }, color: 'green' },
    { key: 'inactive', label: 'Inactive', type: 'count', where: { isActive: false }, color: 'red' },
  ],
  filters: [{ name: 'roleId', label: 'Role', type: 'ref', ref: { resource: 'roles' } }],
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true, list: true },
    { name: 'email', label: 'Email (login)', type: 'email', required: true, list: true },
    { name: 'phone', label: 'Phone', type: 'phone', list: true },
    { name: 'dob', label: 'Date of Birth', type: 'date', list: true },
    { name: 'roleId', label: 'Role', type: 'ref', required: true, ref: { resource: 'roles' }, list: true },
    { name: 'password', label: 'Password', type: 'password', help: 'Required for a new user; leave blank to keep existing' },
    { name: 'branchIds', label: 'Branch scope', type: 'multiref', ref: { resource: 'branches' }, span: 12, help: 'Empty = no branch restriction' },
    { name: 'siteIds', label: 'Site scope', type: 'multiref', ref: { resource: 'sites' }, span: 12, help: 'Empty + role "all sites" = sees everything' },
    { name: 'lastLoginAt', label: 'Last Login', type: 'datetime', readOnly: true, formHidden: true, list: true },
    { name: 'isActive', label: 'Status', type: 'bool', list: true },
  ],
};

export const roles: ResourceDef = {
  key: 'roles',
  model: 'role',
  module: 'roles',
  label: 'Role',
  labelPlural: 'Roles',
  titleField: 'name',
  searchFields: ['name', 'description'],
  defaultSort: { field: 'name', dir: 'asc' },
  fields: [
    { name: 'name', label: 'Role Name', type: 'text', required: true, list: true },
    { name: 'description', label: 'Description', type: 'text', list: true, span: 16 },
    { name: 'allSites', label: 'All sites & branches (no data scoping)', type: 'bool', list: true },
    { name: 'isSystem', label: 'System role', type: 'bool', readOnly: true, formHidden: true, list: true },
  ],
};

export const masterValues: ResourceDef = {
  key: 'master-values',
  model: 'masterValue',
  module: 'master-values',
  label: 'Dropdown Value',
  labelPlural: 'Dropdown Values',
  titleField: 'value',
  searchFields: ['value', 'group'],
  bulkUpload: true,
  defaultSort: { field: 'sortOrder', dir: 'asc' },
  filters: [
    {
      name: 'group',
      label: 'List',
      type: 'select',
      options: Object.entries(MASTER_GROUPS).map(([value, label]) => ({ value, label })),
    },
  ],
  fields: [
    {
      name: 'group', label: 'List', type: 'select', required: true, list: true,
      options: Object.entries(MASTER_GROUPS).map(([value, label]) => ({ value, label })),
    },
    { name: 'value', label: 'Value', type: 'text', required: true, list: true },
    { name: 'sortOrder', label: 'Sort Order', type: 'number', list: true },
    { name: 'isActive', label: 'Active', type: 'bool', list: true },
  ],
};
