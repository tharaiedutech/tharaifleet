/** Status codes + colours for monthly grids and calendar plots ("Color Codes" legends). */

export interface StatusCode {
  code: string;
  label: string;
  short: string; // text shown inside the grid cell
  color: string; // cell background
  text?: string; // cell text colour
  /** counts toward "Operated"/"Present" style summaries */
  positive?: boolean;
  /** weight toward present days (HD = 0.5) */
  weight?: number;
}

export const NO_ENTRY: StatusCode = { code: '', label: 'No Entry', short: '', color: '#f5f5f5', text: '#8c8c8c' };

export const VEHICLE_ATTENDANCE: StatusCode[] = [
  { code: 'OPERATED', label: 'Operated', short: 'OP', color: '#b7eb8f', positive: true },
  { code: 'MECHANIC_SHED', label: 'Mechanic Shed', short: 'MS', color: '#ffd591' },
  { code: 'BREAKDOWN', label: 'Break Down', short: 'BD', color: '#ffa39e' },
  { code: 'HALT', label: 'Halt', short: 'HL', color: '#d3adf7' },
  { code: 'OTHERS', label: 'Others', short: 'OT', color: '#bae0ff' },
];

export const PERSON_ATTENDANCE: StatusCode[] = [
  { code: 'P', label: 'Present', short: 'P', color: '#b7eb8f', positive: true, weight: 1 },
  { code: 'A', label: 'Absent', short: 'A', color: '#ffa39e', weight: 0 },
  { code: 'HD', label: 'Half Day', short: 'HD', color: '#fff1b8', positive: true, weight: 0.5 },
  { code: 'PL', label: 'Paid Leave', short: 'PL', color: '#bae0ff', positive: true, weight: 1 },
  { code: 'WO', label: 'Weekend', short: 'WO', color: '#e6e6e6', weight: 0 },
  { code: 'H', label: 'Holiday', short: 'H', color: '#d3adf7', weight: 0 },
  { code: 'NJ', label: 'Not Joined / Relieved', short: 'NJ', color: '#434343', text: '#fff', weight: 0 },
];

export const SUPERVISOR_ATTENDANCE: StatusCode[] = [
  { code: 'P', label: 'Present', short: 'P', color: '#b7eb8f', positive: true, weight: 1 },
  { code: 'A', label: 'Absent', short: 'A', color: '#ffa39e', weight: 0 },
];

/** Trip Calendar (derived, Phase 2) */
export const TRIP_CALENDAR: StatusCode[] = [
  { code: 'TRIPS_ENDED', label: 'Operated (Trips Ended)', short: '✓', color: '#95de64', positive: true },
  { code: 'NO_DRIVER', label: 'Operated No Driver', short: 'ND', color: '#d9f7be', positive: true },
  { code: 'MECHANIC_SHED', label: 'Mechanic Shed', short: 'MS', color: '#ffd591' },
  { code: 'DOCUMENT_ISSUE', label: 'Document Issue', short: 'DI', color: '#ffccc7' },
  { code: 'NOT_INSPECTED', label: 'Not Inspected', short: 'NI', color: '#fffb8f' },
  { code: 'NO_TRIPS', label: 'No Trips', short: 'NT', color: '#e6f4ff' },
  { code: 'BLOCKED', label: 'Blocked', short: 'BL', color: '#595959', text: '#fff' },
  { code: 'BREAKDOWN', label: 'Break Down', short: 'BD', color: '#ffa39e' },
  { code: 'OTHERS', label: 'Others', short: 'OT', color: '#bae0ff' },
  { code: 'HALT', label: 'Halt', short: 'HL', color: '#d3adf7' },
  { code: 'NO_ACTIVITY', label: 'No Activity', short: '', color: '#f5f5f5' },
];

export const ATTENDANCE_CODES = {
  VEHICLE: VEHICLE_ATTENDANCE,
  DRIVER: PERSON_ATTENDANCE,
  EMPLOYEE: PERSON_ATTENDANCE,
  SUPERVISOR: SUPERVISOR_ATTENDANCE,
} as const;

export type AttendanceKindKey = keyof typeof ATTENDANCE_CODES;

export function findCode(list: StatusCode[], code: string | null | undefined): StatusCode {
  return list.find((c) => c.code === code) ?? NO_ENTRY;
}
