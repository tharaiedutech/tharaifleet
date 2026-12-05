/**
 * e-Challan adapter — pulls traffic challans for a vehicle (by reg no / chassis / engine).
 * Implement EChallanProvider for a real source and select with ECHALLAN_PROVIDER.
 */
export interface ChallanRecord {
  challanNo: string;
  regNo: string;
  challanDate: string; // ISO datetime
  violator?: string;
  dlOrRc?: string;
  status: 'PENDING' | 'PAID' | 'IN_COURT' | 'DISPOSED';
  amount: number;
  offence: string;
  location?: string;
  raw?: unknown;
}

export interface VehicleVerification {
  found: boolean;
  regNo?: string;
  chassisNo?: string;
  engineNo?: string;
  ownerName?: string;
}

export interface EChallanProvider {
  readonly name: string;
  verify(by: 'regNo' | 'chassisNo' | 'engineNo', value: string): Promise<VehicleVerification>;
  fetchChallans(regNo: string): Promise<ChallanRecord[]>;
}

const OFFENCES = [
  ['Over speeding (MV Act 183)', 2000],
  ['Driving without seat belt (194B)', 1000],
  ['Parking in no-parking zone (177)', 500],
  ['Jumping red signal (184)', 1000],
  ['Using mobile phone while driving (184)', 5000],
] as const;

/** ⚠ STUB — generates 0–3 deterministic fake challans per vehicle; no network calls. */
export class StubEChallanProvider implements EChallanProvider {
  readonly name = 'stub';

  async verify(by: 'regNo' | 'chassisNo' | 'engineNo', value: string): Promise<VehicleVerification> {
    if (!value || value.length < 5) return { found: false };
    return { found: true, [by]: value.toUpperCase(), ownerName: 'THARAI TRAVELSS' };
  }

  async fetchChallans(regNo: string): Promise<ChallanRecord[]> {
    const seed = [...regNo].reduce((a, c) => a + c.charCodeAt(0), 0);
    const count = seed % 4;
    const out: ChallanRecord[] = [];
    for (let i = 0; i < count; i++) {
      const [offence, amount] = OFFENCES[(seed + i) % OFFENCES.length];
      const d = new Date(Date.UTC(2026, (seed + i * 3) % 11, 1 + ((seed + i) % 27), 4 + i, 30));
      out.push({
        challanNo: `TN${seed}${i}${regNo.slice(-4)}`,
        regNo,
        challanDate: d.toISOString(),
        violator: 'Driver on duty',
        dlOrRc: 'RC',
        status: i === 0 ? 'PAID' : 'PENDING',
        amount,
        offence,
        location: ['Avinashi Road, Coimbatore', 'GST Road, Chennai', 'Trichy Road, Coimbatore'][(seed + i) % 3],
      });
    }
    return out;
  }
}

export function createEChallanProvider(): EChallanProvider {
  switch (process.env.ECHALLAN_PROVIDER || 'stub') {
    default:
      return new StubEChallanProvider();
  }
}
