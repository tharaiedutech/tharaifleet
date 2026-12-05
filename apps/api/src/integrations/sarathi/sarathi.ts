/**
 * Sarathi / Driving Licence adapter (fetch + auto-verify).
 * Implement SarathiProvider for a real aggregator and select with SARATHI_PROVIDER.
 */
export interface SarathiLicenceDetails {
  licenseNo: string;
  fullName: string;
  fatherOrMotherName?: string;
  dob: string; // YYYY-MM-DD
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  bloodGroup?: string;
  permanentAddress?: string;
  licenseRtoCode?: string;
  licenseRtoName?: string;
  licenseState?: string;
  licenseTrIssue?: string;
  licenseTrExpiry?: string;
  licenseNtIssue?: string;
  licenseNtExpiry?: string;
  badgeNo?: string;
  badgeExpiry?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';
}

export interface SarathiProvider {
  readonly name: string;
  fetch(licenseNo: string, dob: string): Promise<SarathiLicenceDetails | null>;
}

/** ⚠ STUB — deterministic fake licence data; no network calls. */
export class StubSarathiProvider implements SarathiProvider {
  readonly name = 'stub';

  async fetch(licenseNo: string, dob: string): Promise<SarathiLicenceDetails | null> {
    const ln = licenseNo.toUpperCase().replace(/\s/g, '');
    if (ln.length < 8 || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
    const seed = [...ln].reduce((a, c) => a + c.charCodeAt(0), 0);
    const names = ['Murugan K', 'Selvam R', 'Karthik S', 'Ramesh P', 'Ganesan M', 'Vignesh A'];
    const issueYear = 2010 + (seed % 10);
    return {
      licenseNo: ln,
      fullName: names[seed % names.length],
      fatherOrMotherName: 'Kandasamy',
      dob,
      gender: 'MALE',
      bloodGroup: ['O+', 'B+', 'A+', 'AB+'][seed % 4],
      permanentAddress: 'Tamil Nadu',
      licenseRtoCode: ln.slice(0, 4),
      licenseRtoName: `RTO ${ln.slice(0, 4)}`,
      licenseState: 'Tamil Nadu',
      licenseNtIssue: `${issueYear}-03-15`,
      licenseNtExpiry: `${issueYear + 20}-03-14`,
      licenseTrIssue: `${issueYear + 2}-06-10`,
      licenseTrExpiry: `2027-${String(1 + (seed % 12)).padStart(2, '0')}-09`,
      badgeNo: `BDG${seed}`,
      badgeExpiry: `2027-${String(1 + ((seed + 4) % 12)).padStart(2, '0')}-20`,
      status: 'ACTIVE',
    };
  }
}

export function createSarathiProvider(): SarathiProvider {
  switch (process.env.SARATHI_PROVIDER || 'stub') {
    default:
      return new StubSarathiProvider();
  }
}
