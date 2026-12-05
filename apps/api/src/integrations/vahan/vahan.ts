/**
 * Vahan / RC details adapter.
 * Connect a real provider (NIC Vahan API via an authorised aggregator) by implementing
 * VahanProvider and selecting it with VAHAN_PROVIDER=<name>. See docs/INTEGRATIONS.md.
 */
import { formatVehicleNo, normalizeVehicleNo } from '@tharai/shared';

export interface VahanVehicleDetails {
  regNo: string;
  registrationDate?: string; // YYYY-MM-DD
  ownerName?: string;
  ownerFatherName?: string;
  ownerPresentAddress?: string;
  vehicleType?: string;
  fuelType?: 'DIESEL' | 'PETROL' | 'CNG' | 'ELECTRIC';
  brand?: string;
  model?: string;
  chassisNo?: string;
  engineNo?: string;
  manufacturedYear?: number;
  emissionNorms?: string;
  bodyType?: string;
  colour?: string;
  seatCapacity?: number;
  rtoName?: string;
  insuranceCompany?: string;
  insurancePolicyNo?: string;
  insuranceExpiry?: string;
  fitnessExpiry?: string;
  roadTaxExpiry?: string;
  pollutionExpiry?: string;
  permitNo?: string;
  permitExpiry?: string;
  isFinanced?: boolean;
  financierName?: string;
}

export interface VahanProvider {
  readonly name: string;
  fetch(regNo: string): Promise<VahanVehicleDetails | null>;
}

/** ⚠ STUB — returns deterministic fake data so the UI flow can be tested. No network calls. */
export class StubVahanProvider implements VahanProvider {
  readonly name = 'stub';

  async fetch(regNo: string): Promise<VahanVehicleDetails | null> {
    const n = normalizeVehicleNo(regNo);
    if (!n) return null;
    const seed = [...n].reduce((a, c) => a + c.charCodeAt(0), 0);
    const year = 2015 + (seed % 10);
    const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const rtoCode = n.slice(0, 4);
    return {
      regNo: formatVehicleNo(n),
      registrationDate: iso(year, 1 + (seed % 12), 1 + (seed % 27)),
      ownerName: 'THARAI TRAVELSS',
      ownerFatherName: '-',
      ownerPresentAddress: 'Coimbatore, Tamil Nadu',
      vehicleType: 'Bus',
      fuelType: 'DIESEL',
      brand: ['Ashok Leyland', 'Tata', 'Eicher', 'BharatBenz'][seed % 4],
      model: ['Viking', 'Starbus', 'Skyline', '1624'][seed % 4],
      chassisNo: `MAT${seed}${n.slice(-4)}CH`,
      engineNo: `EN${seed * 7}${n.slice(-4)}`,
      manufacturedYear: year,
      emissionNorms: year >= 2020 ? 'BS-VI' : 'BS-IV',
      bodyType: 'Bus Body',
      colour: 'White',
      seatCapacity: [41, 45, 49, 52][seed % 4],
      rtoName: `RTO ${rtoCode}`,
      insuranceCompany: 'New India Assurance',
      insurancePolicyNo: `POL${seed}${year}`,
      insuranceExpiry: iso(2027, 1 + (seed % 12), 10),
      fitnessExpiry: iso(2027, 1 + ((seed + 3) % 12), 15),
      roadTaxExpiry: iso(2027, 1 + ((seed + 5) % 12), 20),
      pollutionExpiry: iso(2027, 1 + ((seed + 1) % 12), 5),
      permitNo: `TN/${rtoCode}/CC/${seed}`,
      permitExpiry: iso(2028, 1 + ((seed + 7) % 12), 25),
      isFinanced: seed % 3 === 0,
      financierName: seed % 3 === 0 ? 'Sundaram Finance' : undefined,
    };
  }
}

export function createVahanProvider(): VahanProvider {
  switch (process.env.VAHAN_PROVIDER || 'stub') {
    // case 'acme': return new AcmeVahanProvider(process.env.VAHAN_API_KEY!);
    default:
      return new StubVahanProvider();
  }
}
