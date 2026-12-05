/**
 * GPS vendor feed adapters.
 * Each vendor (GpsVendor.adapterKey) maps its payload into RawPosition[]. Positions are matched to
 * devices by IMEI. Add a vendor by implementing GpsAdapter and registering it in GPS_ADAPTERS.
 *   push: vendor POSTs to /api/v1/gps/ingest/<vendorId> with header "x-feed-token: <token>"
 *   pull: Tharai Fleet polls the vendor (implement pull(); scheduled by GpsService)
 */
export interface RawPosition {
  imei: string;
  lat: number;
  lng: number;
  recordedAt: Date;
  speedKmph?: number;
  heading?: number;
  ignition?: boolean;
  odometer?: number;
}

export interface GpsAdapter {
  readonly key: string;
  readonly label: string;
  /** parse an HTTP push body */
  parsePush?(body: unknown): RawPosition[];
  /** poll the vendor (returns positions since last poll) */
  pull?(config: Record<string, unknown>, devices: { imei: string }[]): Promise<RawPosition[]>;
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : Number(v));

/**
 * Generic JSON — one object or an array:
 *   { "imei": "86...", "lat": 11.01, "lng": 76.95, "ts": "2026-12-04T10:15:00+05:30", "speed": 32, "heading": 90, "ignition": true, "odometer": 123456 }
 * Also accepts latitude/longitude, time/timestamp (ISO or epoch seconds/ms) and deviceId for imei.
 */
export const genericJsonAdapter: GpsAdapter = {
  key: 'generic-json',
  label: 'Generic JSON push',
  parsePush(body) {
    const list = Array.isArray(body) ? body : Array.isArray((body as any)?.positions) ? (body as any).positions : [body];
    const out: RawPosition[] = [];
    for (const p of list as any[]) {
      const imei = String(p?.imei ?? p?.deviceId ?? '').trim();
      const lat = num(p?.lat ?? p?.latitude);
      const lng = num(p?.lng ?? p?.lon ?? p?.longitude);
      if (!imei || lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      const t = p?.ts ?? p?.time ?? p?.timestamp;
      let recordedAt = new Date();
      if (typeof t === 'number') recordedAt = new Date(t < 1e12 ? t * 1000 : t);
      else if (t) recordedAt = new Date(t);
      if (isNaN(recordedAt.getTime())) continue;
      out.push({ imei, lat, lng, recordedAt, speedKmph: num(p?.speed), heading: num(p?.heading ?? p?.course), ignition: p?.ignition === undefined ? undefined : Boolean(p.ignition), odometer: num(p?.odometer) });
    }
    return out;
  },
};

/** ⚠ DEMO — the simulator is driven by GpsService (moves devices around their vehicle's site). */
export const simulatorAdapter: GpsAdapter = { key: 'simulator', label: 'Simulator (demo)' };

export const GPS_ADAPTERS: Record<string, GpsAdapter> = {
  [genericJsonAdapter.key]: genericJsonAdapter,
  [simulatorAdapter.key]: simulatorAdapter,
};

/** Haversine distance in km */
export function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Distance travelled along a time-ordered track, ignoring
 *  - jitter: hops < 15 m while (nearly) stationary
 *  - glitches: hops implying > 150 km/h
 */
export function trackKm(points: { lat: number; lng: number; t: number; speed?: number | null }[]) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const d = km(a.lat, a.lng, b.lat, b.lng);
    const hrs = Math.max((b.t - a.t) / 3600000, 1 / 3600);
    if (d / hrs > 150) continue;
    if (d < 0.015 && (b.speed ?? 0) < 3) continue;
    total += d;
  }
  return Math.round(total * 10) / 10;
}
