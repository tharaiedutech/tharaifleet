/* Seed: realistic sample data for Tharai Travelss (all people/clients are fictional).
 * Run: npm run db:seed            (skips if the company already exists)
 *      npm run db:seed -- --reset (wipes Phase-1 data for the company first)
 */
import { PrismaClient, type FuelType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { ALL_MODULE_KEYS, DEFAULT_ALERT_RULES, emiAmount } from '@tharai/shared';
import { buildSchedule } from '../../src/modules/loans/loan.schedule';
import { generate, periodFor, seedPayrollDefaults } from '../../src/modules/payroll/payroll.engine';
import { loadEnv } from '../../src/env';
import * as path from 'path';

loadEnv(path.resolve(__dirname, '../../.env'));
const prisma = new PrismaClient();

// deterministic PRNG so every seed run gives the same data
let s = 20261204;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const IST = 330 * 60000;
const todayIso = new Date(Date.now() + IST).toISOString().slice(0, 10);
const day = (offset: number) => {
  const d = new Date(todayIso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
};
const at = (d: Date, hh: number, mm: number) => new Date(d.getTime() + (hh * 60 + mm) * 60000 - IST);

async function main() {
  const reset = process.argv.includes('--reset');
  let company = await prisma.company.findFirst({ where: { name: 'Tharai Travelss' } });
  if (company && !reset) {
    console.log('Company already seeded — run with --reset to rebuild sample data.');
    return;
  }
  if (company && reset) await wipe(company.id);
  company ??= await prisma.company.create({
    data: { name: 'Tharai Travelss', legalName: 'Tharai Travelss', gstin: '33ABCDE1234F1Z5', address: 'Avinashi Road, Coimbatore 641018', phone: '0422-2345678', email: 'tours@tharai.in' },
  });
  const C = company.id;
  console.log('Seeding company', C);

  // ── Roles & users ──
  const view = (m: string) => ({ module: m, canView: true, canAdd: false, canEdit: false, canDelete: false, canExport: true, canApprove: false });
  const full = (m: string) => ({ module: m, canView: true, canAdd: true, canEdit: true, canDelete: true, canExport: true, canApprove: true });
  const keys = ALL_MODULE_KEYS.filter((k) => !k.endsWith('.inactive'));
  const finance = ['dashboard', 'daybook', 'expenses', 'loans', 'loans.dashboard', 'advances', 'payroll.components', 'payroll.templates', 'payroll.run', 'bank-accounts', 'reports', 'fuel-entries', 'bowser-entries', 'fuel-card'];
  const supervisorMods = ['dashboard', 'trips', 'trips.planning', 'fuel-entries', 'expenses', 'supervisors.attendance', 'drivers.attendance', 'vehicles.attendance', 'vehicles', 'drivers'];

  const admin = await prisma.role.create({ data: { companyId: C, name: 'Admin', description: 'Full access', isSystem: true, allSites: true } });
  const manager = await prisma.role.create({
    data: {
      companyId: C, name: 'Manager', description: 'Operations manager — all modules, no user/role admin', isSystem: true, allSites: true,
      permissions: { create: keys.filter((k) => k !== 'roles' && k !== 'users').map(full) },
    },
  });
  const accountant = await prisma.role.create({
    data: {
      companyId: C, name: 'Accountant', description: 'Finance modules; read-only elsewhere', isSystem: true, allSites: true,
      permissions: { create: keys.filter((k) => k !== 'roles' && k !== 'users').map((k) => (finance.includes(k) ? full(k) : view(k))) },
    },
  });
  const supRole = await prisma.role.create({
    data: {
      companyId: C, name: 'Supervisor', description: 'Site supervisor — own sites only, mobile entry', isSystem: true, allSites: false,
      permissions: {
        create: supervisorMods.map((m) =>
          ['vehicles', 'drivers', 'dashboard'].includes(m) ? { ...view(m), canExport: false } : { module: m, canView: true, canAdd: true, canEdit: true, canDelete: false, canExport: false, canApprove: false },
        ),
      },
    },
  });

  const pw = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'Tharai@123', 10);
  await prisma.user.create({ data: { companyId: C, name: 'Tharai Admin', email: (process.env.SEED_ADMIN_EMAIL || 'admin@tharai.in').toLowerCase(), phone: '9842000001', roleId: admin.id, passwordHash: pw } });
  await prisma.user.create({ data: { companyId: C, name: 'Senthil Kumar', email: 'manager@tharai.in', phone: '9842000002', roleId: manager.id, passwordHash: pw } });
  await prisma.user.create({ data: { companyId: C, name: 'Lakshmi Priya', email: 'accounts@tharai.in', phone: '9842000003', roleId: accountant.id, passwordHash: pw } });

  // ── Dropdown values ──
  const masters: Record<string, string[]> = {
    VEHICLE_TYPE: ['Bus', 'Mini Bus', 'Tempo Traveller', 'Car', 'Bowser'],
    BRAND: ['Ashok Leyland', 'Tata Motors', 'Eicher', 'BharatBenz', 'Force Motors'],
    OWNERSHIP_TYPE: ['Owned', 'Attached', 'Leased'],
    OPERATION_TYPE: ['Staff Transport', 'College Transport', 'Tourist'],
    SHIFT: ['GN', 'S1', 'S2', 'S3', 'NIGHT'],
    DEPARTMENT: ['Operations', 'Accounts', 'Maintenance', 'HR', 'Administration'],
    DESIGNATION: ['Transport Manager', 'Accountant', 'Fleet Executive', 'Mechanic', 'Office Assistant'],
  };
  await prisma.masterValue.createMany({
    data: Object.entries(masters).flatMap(([group, vals]) => vals.map((value, i) => ({ companyId: C, group, value, sortOrder: i }))),
  });

  // ── Branch → Zone → Site → Route ──
  const hoBranch = await prisma.branch.create({
    data: {
      companyId: C, code: 'CBE-HO', officeType: 'Head Office', name: 'Coimbatore Head Office', officeNo: '12/4', floors: 2, rooms: 8, sqFt: 2400,
      address: '12/4 Avinashi Road, Peelamedu', state: 'Tamil Nadu', city: 'Coimbatore', pincode: '641004',
      ownerName: 'R. Palanisamy', ownerMobile: '9443012345', rentType: 'Rented', rentStart: day(-700), rentEnd: day(395), monthlyRent: 65000,
    },
  });
  const chnBranch = await prisma.branch.create({
    data: {
      companyId: C, code: 'CHN-BR', officeType: 'Branch', name: 'Chennai Branch', officeNo: '45', floors: 1, rooms: 3, sqFt: 900,
      address: '45 GST Road, Guduvanchery', state: 'Tamil Nadu', city: 'Chennai', pincode: '603202',
      ownerName: 'S. Meenakshi', ownerMobile: '9444098765', rentType: 'Rented', rentStart: day(-400), rentEnd: day(20), monthlyRent: 28000,
    },
  });
  const clients = await Promise.all(
    [
      { name: 'Kovai Institute of Technology', contactName: 'Dr. A. Ravi', phone: '9865011111' },
      { name: 'Ranga Knit Exports', contactName: 'M. Sundar', phone: '9865022222' },
      { name: 'Oragadam Auto Parts Pvt Ltd', contactName: 'K. Divya', phone: '9865033333' },
    ].map((c) => prisma.client.create({ data: { companyId: C, ...c } })),
  );
  const zCbe = await prisma.zone.create({ data: { companyId: C, code: 'Z-CBE', name: 'Coimbatore Zone', city: 'Coimbatore', radiusKm: 60, branchId: hoBranch.id, clientId: clients[0].id, targetMarginPct: 12 } });
  const zChn = await prisma.zone.create({ data: { companyId: C, code: 'Z-CHN', name: 'Chennai South Zone', city: 'Chennai', radiusKm: 50, branchId: chnBranch.id, clientId: clients[2].id, targetMarginPct: 10 } });

  const siteDefs = [
    { name: 'Kovai Institute of Technology', code: 'KIT', zoneId: zCbe.id, lat: 11.0812, lng: 76.9958, address: 'Saravanampatti, Coimbatore', geofenceMeters: 400 },
    { name: 'Ranga Knit Exports – Tiruppur', code: 'RKE', zoneId: zCbe.id, lat: 11.1085, lng: 77.3411, address: 'SIDCO, Tiruppur', geofenceMeters: 300 },
    { name: 'Oragadam Auto Parts Plant', code: 'OAP', zoneId: zChn.id, lat: 12.8357, lng: 79.945, address: 'SIPCOT Oragadam, Kanchipuram', geofenceMeters: 500 },
  ];
  const sites = [];
  for (const sd of siteDefs) sites.push(await prisma.site.create({ data: { companyId: C, ...sd } }));

  const stops: Record<string, string[]> = {
    KIT: ['Gandhipuram', 'Peelamedu', 'Hope College', 'Ganapathy', 'Singanallur', 'Ukkadam', 'RS Puram', 'Thudiyalur', 'Kalapatti', 'Vadavalli'],
    RKE: ['Tiruppur Old Bus Stand', 'Avinashi', 'Palladam', 'Kangeyam Road', 'Anupparpalayam', 'Perumanallur', 'Uthukuli', 'Vellakovil'],
    OAP: ['Tambaram', 'Guduvanchery', 'Chengalpattu', 'Sriperumbudur', 'Padappai', 'Vandalur', 'Urapakkam', 'Maraimalai Nagar', 'Singaperumal Koil'],
  };
  const routes: any[] = [];
  for (const [si, site] of sites.entries()) {
    const pool = stops[site.code];
    for (let r = 1; r <= 4; r++) {
      const shift = ['GN', 'S1', 'S2', 'GN'][r - 1];
      const pts = Array.from({ length: 4 }, (_, i) => pool[(r * 2 + i) % pool.length]);
      routes.push(
        await prisma.route.create({
          data: {
            companyId: C, siteId: site.id, code: `${site.code}-R${String(r).padStart(2, '0')}`, name: `${pts[0]} – ${site.code}`,
            effectiveDate: day(-180), dropPlace: site.name, shiftCode: shift, rotation: 'Mon–Sat', freezeKm: [38, 46, 52, 61][r - 1] + si * 4,
            pickupPoints: { create: pts.map((p, i) => ({ seq: i + 1, name: p, pickupTime: `0${6 + Math.floor(i / 2)}:${i % 2 ? '45' : '15'}` })) },
          },
        }),
      );
    }
  }

  // ── Vehicles (20) ──
  const regs = [
    'TN37DB4521', 'TN37DC1180', 'TN38BX7734', 'TN38CA2206', 'TN66AJ9012', 'TN66AK3348', 'TN37DE5590', 'TN38CB6671', 'TN99F2210', 'TN37DF8812',
    'TN39CK4455', 'TN39CL0917', 'TN39CM2268', 'TN42AV7743', 'TN39CN5511', 'TN11AH6640', 'TN11AJ2287', 'TN14Q7721', 'TN11AK9054', 'TN14R3306',
  ];
  const models: Record<string, string[]> = { 'Ashok Leyland': ['Viking', 'Lynx Smart', 'Falcon'], 'Tata Motors': ['Starbus', 'Ultra', 'Cityride'], Eicher: ['Skyline Pro', 'Starline'], BharatBenz: ['1624 Staff Bus'], 'Force Motors': ['Traveller 26'] };
  const vehicles: any[] = [];
  for (const [i, regNo] of regs.entries()) {
    const site = sites[i < 8 ? 0 : i < 15 ? 1 : 2];
    const siteRoutes = routes.filter((r) => r.siteId === site.id);
    const brand = i % 7 === 6 ? 'Force Motors' : pick(['Ashok Leyland', 'Tata Motors', 'Eicher', 'BharatBenz']);
    const type = brand === 'Force Motors' ? 'Tempo Traveller' : i % 5 === 4 ? 'Mini Bus' : 'Bus';
    const year = int(2016, 2024);
    // a spread of document states: some expired, some within 30 days, most fine
    const exp = (k: number) => (i % 9 === k ? day(-int(3, 20)) : i % 6 === k ? day(int(3, 28)) : day(int(60, 500)));
    vehicles.push(
      await prisma.vehicle.create({
        data: {
          companyId: C, regNo, enrolledDate: day(-int(60, 900)), siteId: site.id, routeId: siteRoutes[i % 4]?.id,
          registrationDate: new Date(Date.UTC(year, int(0, 11), int(1, 27))), vehicleType: type, fuelType: 'DIESEL' as FuelType,
          ownershipType: i % 6 === 5 ? 'Attached' : 'Owned', operationType: site.code === 'KIT' ? 'College Transport' : 'Staff Transport',
          brand, model: pick(models[brand]), engineNo: `EN${int(100000, 999999)}`, chassisNo: `MAT${int(1000000, 9999999)}`, isAc: i % 4 === 0,
          emissionNorms: year >= 2020 ? 'BS-VI' : 'BS-IV', manufacturedYear: year, bodyType: 'Bus Body', rtoName: `RTO ${regNo.slice(0, 4)}`,
          colour: 'White', seatCapacity: type === 'Tempo Traveller' ? 26 : type === 'Mini Bus' ? 32 : pick([41, 45, 49, 52]),
          tankCapacity: type === 'Bus' ? 200 : 90, noOfWheels: type === 'Bus' ? 6 : 4, noOfStepney: 1,
          targetMileage: type === 'Bus' ? 4.5 : type === 'Mini Bus' ? 6.5 : 9, vehicleLengthFt: type === 'Bus' ? 36 : 24,
          ownerName: 'Tharai Travelss', insuranceCompany: pick(['New India Assurance', 'United India Insurance', 'ICICI Lombard']),
          insurancePolicyNo: `POL${int(10000000, 99999999)}`, insuranceIssued: day(-300), insuranceExpiry: exp(0),
          isFinanced: i % 3 === 0, financierName: i % 3 === 0 ? pick(['Sundaram Finance', 'Shriram Finance', 'HDFC Bank']) : null,
          roadTaxPaid: day(-90), roadTaxExpiry: exp(1), fitnessIssued: day(-200), fitnessExpiry: exp(2),
          pollutionCertNo: `PUC${int(100000, 999999)}`, pollutionIssued: day(-150), pollutionExpiry: exp(3),
          permitNo: `TN/${regNo.slice(2, 4)}/CC/${int(1000, 9999)}`, permitExpiry: exp(4),
          nationalPermitNo: i % 4 === 0 ? `NP${int(10000, 99999)}` : null, nationalPermitExpiry: i % 4 === 0 ? exp(5) : null,
          currentOdometer: int(85000, 420000),
          permits: i % 5 === 0 ? { create: [{ name: 'Kerala Temporary Permit', number: `KL-TP-${int(100, 999)}`, issuedDate: day(-20), expiryDate: day(int(-5, 40)) }] } : undefined,
        },
      }),
    );
  }
  // one deactivated vehicle for the Inactive page
  await prisma.vehicle.create({
    data: { companyId: C, regNo: 'TN37BZ1102', vehicleType: 'Bus', fuelType: 'DIESEL', brand: 'Tata Motors', model: 'Starbus', siteId: sites[0].id, isActive: false, inactiveDate: day(-40), inactiveReason: 'Sold — 15 years old' },
  });

  // ── Drivers (20) ──
  const first = ['Murugan', 'Selvam', 'Karthikeyan', 'Ramesh', 'Ganesan', 'Vignesh', 'Saravanan', 'Prakash', 'Senthil', 'Manikandan', 'Arul', 'Balaji', 'Dinesh', 'Elango', 'Gopal', 'Kumaresan', 'Mohan', 'Natarajan', 'Palani', 'Rajkumar'];
  const initials = ['K', 'R', 'S', 'P', 'M', 'A', 'V', 'T'];
  const drivers: any[] = [];
  for (let i = 0; i < 20; i++) {
    const site = sites[i < 8 ? 0 : i < 15 ? 1 : 2];
    const exp = (k: number) => (i % 7 === k ? day(-int(2, 15)) : i % 5 === k ? day(int(5, 29)) : day(int(90, 900)));
    const n = String(i + 1).padStart(4, '0');
    drivers.push(
      await prisma.driver.create({
        data: {
          companyId: C, uniqueId: `TF-DRV-${String(i + 1).padStart(5, '0')}`, driverCode: `DRV-${n}`, fullName: `${first[i]} ${pick(initials)}`,
          fatherOrMotherName: `${pick(first)} ${pick(initials)}`, gender: 'MALE', mobile: `9${int(600000000, 999999999)}`,
          dateOfJoining: day(-int(90, 2000)), dob: new Date(Date.UTC(int(1970, 1995), int(0, 11), int(1, 27))), bloodGroup: pick(['O+', 'B+', 'A+', 'AB+', 'O-']),
          permanentAddress: `${int(1, 120)}, ${pick(['Gandhi Nagar', 'Nehru Street', 'Kamarajar Salai', 'Bharathi Nagar'])}, ${site.code === 'OAP' ? 'Chengalpattu' : 'Coimbatore'}`,
          permanentPin: site.code === 'OAP' ? '603001' : '641012', siteId: site.id, location: site.code === 'OAP' ? 'Chennai' : site.code === 'RKE' ? 'Tiruppur' : 'Coimbatore',
          licenseNo: `TN${site.code === 'OAP' ? '14' : '37'}${int(2005, 2018)}000${int(1000, 9999)}`, licenseRtoCode: site.code === 'OAP' ? 'TN14' : 'TN37', licenseState: 'Tamil Nadu',
          licenseNtIssue: day(-int(3000, 6000)), licenseNtExpiry: day(int(1000, 5000)), licenseTrIssue: day(-int(400, 1500)), licenseTrExpiry: exp(0),
          badgeNo: `BDG${int(10000, 99999)}`, badgeIssued: day(-700), badgeExpiry: exp(1), pvcExpiry: exp(2), bgvExpiry: exp(3), medicalExpiry: exp(4),
          salaryType: 'MONTHLY', salary: pick([18000, 19500, 21000, 22500]), epfUan: `1009${int(10000000, 99999999)}`,
          bankName: pick(['Indian Bank', 'Canara Bank', 'State Bank of India', 'Karur Vysya Bank']), bankAccountNo: String(int(100000000, 999999999)) + String(int(100, 999)), bankIfsc: pick(['IDIB000C032', 'CNRB0001234', 'SBIN0000851', 'KVBL0001101']),
          references: { create: [{ name: `${pick(first)} ${pick(initials)}`, relation: 'Neighbour', mobile: `9${int(600000000, 999999999)}` }] },
        },
      }),
    );
  }
  await prisma.sequence.createMany({ data: [{ companyId: C, key: 'TF-DRV', next: 21 }, { companyId: C, key: 'DRV', next: 21 }] });
  // default drivers on routes
  for (const [i, r] of routes.entries()) {
    const v = vehicles.find((x) => x.routeId === r.id);
    await prisma.route.update({ where: { id: r.id }, data: { defaultVehicleId: v?.id, defaultDriverId: drivers[i % 20].id } });
  }

  // ── Supporting staff ──
  await prisma.supportStaff.createMany({
    data: [
      { name: 'Muthu Lakshmi', jobRole: 'Attender', contact: '9790011223', siteId: sites[0].id },
      { name: 'Kannan R', jobRole: 'Helper', contact: '9790011224', siteId: sites[0].id },
      { name: 'Valli S', jobRole: 'Cleaner', contact: '9790011225', siteId: sites[1].id },
      { name: 'Arumugam P', jobRole: 'Helper', contact: '9790011226', siteId: sites[1].id },
      { name: 'Jaya M', jobRole: 'Attender', contact: '9790011227', siteId: sites[2].id },
      { name: 'Siva K', jobRole: 'Mechanic', contact: '9790011228', siteId: sites[2].id },
    ].map((x) => ({ ...x, companyId: C })),
  });

  // ── Supervisors (one per site, each with a login) ──
  const supNames = ['Prabhu Shankar', 'Revathi Mohan', 'Imran Basha'];
  const supervisors = [];
  for (const [i, site] of sites.entries()) {
    const email = `supervisor${i + 1}@tharai.in`;
    const u = await prisma.user.create({ data: { companyId: C, name: supNames[i], email, phone: `98420001${i + 1}0`, roleId: supRole.id, passwordHash: pw } });
    supervisors.push(
      await prisma.supervisor.create({
        data: {
          companyId: C, userId: u.id, name: supNames[i], email, phone: `98420001${i + 1}0`, dob: day(-int(9000, 15000)), rangeMeters: 300,
          address: site.address, bloodGroup: pick(['O+', 'B+']),
          emergencyContacts: [{ name: 'Family', relation: 'Spouse', phone: `94430${int(10000, 99999)}` }],
          sites: { create: [{ siteId: site.id }] },
        },
      }),
    );
  }

  // ── Master trip sheet: a pickup + drop template per route ──
  const templates: any[] = [];
  for (const [ri, r] of routes.entries()) {
    const v = vehicles.find((x) => x.routeId === r.id);
    for (const type of ['PICKUP', 'DROP'] as const) {
      const [st, en] = type === 'PICKUP' ? ['06:30', '08:15'] : ['17:15', '19:00'];
      templates.push(
        await prisma.routeTemplate.create({
          data: {
            companyId: C, name: `${r.code} ${type === 'PICKUP' ? 'Morning Pickup' : 'Evening Drop'}`, siteId: r.siteId, routeId: r.id, tripType: type,
            shiftCode: r.shiftCode, startTime: st, endTime: en, freezeKm: r.freezeKm, vehicleId: v?.id, driverId: drivers[ri % 20].id,
            startingPoint: type === 'PICKUP' ? r.name.split(' – ')[0] : r.dropPlace, endingPoint: type === 'PICKUP' ? r.dropPlace : r.name.split(' – ')[0],
          },
        }),
      );
    }
  }

  // ── Last 30 days: trips + vehicle/driver/supervisor attendance (odometer runs continuously per vehicle) ──
  let tripSeq = 0;
  const odo = vehicles.map((v, i) => 100000 + i * 9137);
  const lastFillOdo = [...odo];
  // history from the 1st of last month, so last month's payroll has a full month of attendance
  const DAYS = Math.round((day(0).getTime() - Date.UTC(day(0).getUTCFullYear(), day(0).getUTCMonth() - 1, 1)) / 86400000) + 1;
  const istIso = (d: Date) => d.toISOString().slice(0, 10);
  // fuel stations + bowser (needed for daily fills)
  const stations = [];
  for (const [i, s] of [
    { name: 'Sri Murugan Fuels (BPCL)', supplierName: 'BPCL', address: 'Saravanampatti, Coimbatore', contact: '9443300101' },
    { name: 'Kongu Petroleum (Indian Oil)', supplierName: 'Indian Oil', address: 'Avinashi Road, Tiruppur', contact: '9443300102' },
    { name: 'GST Road Service Station (HPCL)', supplierName: 'HPCL', address: 'Guduvanchery, Chengalpattu', contact: '9443300103' },
  ].entries()) {
    stations.push(await prisma.fuelStation.create({ data: { companyId: C, ...s, sites: { create: [{ siteId: sites[i].id }] } } }));
  }
  const bowserVeh = await prisma.vehicle.create({
    data: { companyId: C, regNo: 'TN37DX7001', vehicleType: 'Bowser', fuelType: 'DIESEL', brand: 'Tata Motors', model: 'LPT 1109 Tanker', siteId: sites[0].id, manufacturedYear: 2021, registrationDate: day(-1500), ownershipType: 'Owned', operationType: 'Staff Transport', insuranceExpiry: day(200), fitnessExpiry: day(300), roadTaxExpiry: day(150), pollutionExpiry: day(90), permitExpiry: day(400) },
  });
  const bowser = await prisma.bowser.create({ data: { companyId: C, name: 'Coimbatore Bowser 1', vehicleId: bowserVeh.id, capacityL: 4000, fuelType: 'DIESEL' } });
  let bowserLitres = 0;
  const bowserIn = async (d: Date, qty: number) => {
    const rate = 89.6 + rnd() * 1.2;
    const cost = Math.round(qty * rate * 100) / 100;
    const paid = rnd() < 0.7 ? cost : rnd() < 0.5 ? Math.round(cost / 2) : 0;
    await prisma.bowserEntry.create({
      data: { companyId: C, entryDate: at(d, 9, 0), bowserId: bowser.id, stationId: stations[0].id, fuelType: 'DIESEL', qty, rate: Math.round(rate * 100) / 100, cost, paidAmount: paid, paymentStatus: paid >= cost ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID', invoiceNo: `BPCL/INV/${int(10000, 99999)}` },
    });
    bowserLitres += qty;
  };
  await bowserIn(day(-DAYS), 3500);
  let fuelCount = 0;
  const lastFull = vehicles.map(() => true);

  for (let off = -(DAYS - 1); off <= 0; off++) {
    const d = day(off);
    const sunday = d.getUTCDay() === 0;
    const ymd = istIso(d).replace(/-/g, '');
    let daySeq = 0;
    if (off === -15) await bowserIn(d, 3000);
    for (const sup of supervisors) {
      await prisma.attendance.create({
        data: {
          companyId: C, kind: 'SUPERVISOR', supervisorId: sup.id, date: d, code: sunday ? 'A' : rnd() < 0.93 ? 'P' : 'A',
          checkInAt: sunday ? null : at(d, 6, int(0, 40)), checkOutAt: sunday || off === 0 ? null : at(d, 18, int(0, 50)),
        },
      });
    }
    for (const [vi, v] of vehicles.entries()) {
      const roll = rnd();
      const vCode = sunday ? 'HALT' : roll < 0.86 ? 'OPERATED' : roll < 0.92 ? 'MECHANIC_SHED' : roll < 0.96 ? 'BREAKDOWN' : 'OTHERS';
      if (off < 0 || vCode !== 'OPERATED') await prisma.attendance.create({ data: { companyId: C, kind: 'VEHICLE', vehicleId: v.id, date: d, code: vCode } });
      const drv = drivers[vi];
      const dCode = sunday ? 'WO' : vCode === 'OPERATED' ? (rnd() < 0.05 ? 'HD' : 'P') : rnd() < 0.5 ? 'A' : 'P';
      await prisma.attendance.create({ data: { companyId: C, kind: 'DRIVER', driverId: drv.id, date: d, code: dCode } });
      if (vCode !== 'OPERATED' || !v.routeId) continue;
      const route = routes.find((r) => r.id === v.routeId)!;
      for (const type of ['PICKUP', 'DROP'] as const) {
        tripSeq++;
        daySeq++;
        const tpl = templates.find((t) => t.routeId === route.id && t.tripType === type);
        const start = type === 'PICKUP' ? at(d, 6, 30) : at(d, 17, 15);
        const ended = off < 0 || type === 'PICKUP';
        const km = Number(route.freezeKm) + int(-3, 6);
        const startOdo = odo[vi] + int(2, 8); // dead km between trips
        if (ended) odo[vi] = startOdo + km;
        await prisma.trip.create({
          data: {
            companyId: C, tripNo: `TRP-${ymd}-${String(daySeq).padStart(4, '0')}`, tripDate: d, siteId: route.siteId, routeId: route.id, templateId: tpl?.id,
            routeName: route.name, routeCode: route.code, assignedVehicleId: v.id, operatedVehicleId: v.id,
            assignedDriverId: drv.id, operatedDriverId: dCode === 'A' ? null : drv.id,
            scheduledStart: start, scheduledEnd: new Date(start.getTime() + 105 * 60000),
            actualStart: ended ? new Date(start.getTime() + int(-5, 10) * 60000) : null,
            actualEnd: ended ? new Date(start.getTime() + int(95, 125) * 60000) : null,
            status: ended ? 'ENDED' : 'SCHEDULED', shiftCode: route.shiftCode, tripType: type, freezeKm: route.freezeKm,
            department: pick(['Production', 'Quality', 'Admin', 'Students', 'Staff']),
            billingKm: ended ? Math.max(km, Number(route.freezeKm)) : null, startOdometer: ended ? startOdo : null, endOdometer: ended ? startOdo + km : null,
            odometerKm: ended ? km : null, gpsKm: ended ? Math.round((km - rnd() * 2.5) * 10) / 10 : null,
            startingPoint: type === 'PICKUP' ? route.name.split(' – ')[0] : route.dropPlace,
            endingPoint: type === 'PICKUP' ? route.dropPlace : route.name.split(' – ')[0], tollsCrossed: route.siteId === sites[2].id ? 1 : 0,
          },
        });
      }
      // refuel when ~350+ km since last fill (full tank) — mileage around the vehicle's target ± 12%
      if (odo[vi] - lastFillOdo[vi] > 330 && off < 0) {
        const target = Number(v.targetMileage ?? 4.5);
        const mileage = target * (0.88 + rnd() * 0.24);
        const qty = Math.round(((odo[vi] - lastFillOdo[vi]) / mileage) * 100) / 100;
        const fromBowser = v.siteId === sites[0].id && rnd() < 0.5 && bowserLitres > qty + 50;
        const rate = Math.round((89.4 + rnd() * 1.5) * 100) / 100;
        const cost = Math.round(qty * rate * 100) / 100;
        const paid = fromBowser || rnd() < 0.75 ? cost : rnd() < 0.5 ? Math.round(cost * 0.4) : 0;
        const site = sites.find((s) => s.id === v.siteId)!;
        const station = stations[sites.indexOf(site)];
        const prev = await prisma.fuelEntry.findFirst({ where: { vehicleId: v.id, odometer: { not: null } }, orderBy: { entryDate: 'desc' } });
        const kmSince = prev ? odo[vi] - Number(prev.odometer) : null;
        await prisma.fuelEntry.create({
          data: {
            companyId: C, entryDate: at(d, 19, int(15, 50)), source: fromBowser ? 'BOWSER' : 'STATION', stationId: fromBowser ? null : station.id, bowserId: fromBowser ? bowser.id : null,
            vehicleId: v.id, driverId: drv.id, siteId: v.siteId, fuelType: 'DIESEL', odometer: odo[vi], prevOdometer: prev?.odometer ?? null, kmSinceLast: kmSince,
            qty, rate, cost, mileage: prev && lastFull[vi] && kmSince ? Math.round((kmSince / qty) * 100) / 100 : null, isFullTank: true,
            paidAmount: paid, paymentStatus: paid >= cost ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID', billNo: fromBowser ? null : `B${int(100000, 999999)}`,
          },
        });
        if (fromBowser) bowserLitres -= qty;
        lastFillOdo[vi] = odo[vi];
        lastFull[vi] = true;
        fuelCount++;
      }
    }
    await prisma.sequence.upsert({
      where: { companyId_key: { companyId: C, key: `TRP-${ymd}` } },
      create: { companyId: C, key: `TRP-${ymd}`, next: daySeq + 1 },
      update: { next: daySeq + 1 },
    });
  }
  for (const [vi, v] of vehicles.entries()) await prisma.vehicle.update({ where: { id: v.id }, data: { currentOdometer: odo[vi] } });

  // ── BPCL fuel card statement (last 10 days; Tiruppur vehicles fill by card) ──
  const cardVehicles = vehicles.filter((v) => v.siteId === sites[1].id).slice(0, 5);
  let wallet = 250000;
  for (let i = 0; i < 12; i++) {
    const v = cardVehicles[i % cardVehicles.length];
    const qty = Math.round((40 + rnd() * 60) * 100) / 100;
    const rate = 90.12;
    const amount = Math.round(qty * rate * 100) / 100;
    wallet -= amount;
    await prisma.fuelCardTxn.create({
      data: {
        companyId: C, provider: 'BPCL', txnId: `BPCL${20261100 + i}${int(100, 999)}`, txnDate: at(day(-10 + Math.floor(i / 1.3)), int(8, 20), int(0, 59)), product: 'HSD',
        qty, rate, amount, vehicleId: i % 6 === 5 ? null : v.id, vehicleRegNo: i % 6 === 5 ? 'TN39XX0000' : v.regNo, stationName: 'Kongu Petroleum', location: 'Tiruppur',
        wallet: 'Fleet Wallet 1', walletBalance: Math.round(wallet * 100) / 100,
      },
    });
  }

  // ── AdBlue: purchase → distribute to sites → vehicle fills → returns ──
  await prisma.adBluePurchase.createMany({
    data: [
      { companyId: C, purchaseDate: day(-40), purchaseFrom: 'Kovai Lubes & Agencies', maker: 'Castrol AdBlue', invoiceNo: 'KLA/2026/882', containers: 60, litres: 1200, amount: 66000, status: 'RECEIVED' },
      { companyId: C, purchaseDate: day(-12), purchaseFrom: 'Chennai Auto Fluids', maker: 'Gulf AdBlue', invoiceNo: 'CAF/7731', containers: 40, litres: 800, amount: 42400, status: 'RECEIVED' },
    ],
  });
  for (const [i, s] of sites.entries()) {
    await prisma.adBlueDistribution.create({ data: { companyId: C, siteId: s.id, distDate: day(-38 + i), maker: 'Castrol AdBlue', containers: 15, litres: 300, handoverBy: 'Stores – Coimbatore HO' } });
  }
  const bs6 = vehicles.filter((v) => v.emissionNorms === 'BS-VI');
  for (const v of bs6) {
    let o = Number(v.currentOdometer ?? 100000) - 3000;
    for (let k = 0; k < 2; k++) {
      o += 1400 + int(0, 300);
      await prisma.adBlueEntry.create({ data: { companyId: C, entryDate: day(-30 + k * 14 + int(0, 3)), siteId: v.siteId, vehicleId: v.id, odometer: Math.min(o, odo[vehicles.indexOf(v)]), litres: 20, refillDate: day(-16 + k * 14), kmSinceLast: k ? 1500 : null } });
    }
  }
  await prisma.adBlueReturn.create({ data: { companyId: C, siteId: sites[2].id, returnDate: day(-5), maker: 'Castrol AdBlue', containers: 2, litres: 40, returnBy: 'Imran Basha', returnTo: 'Stores – Chennai', amount: 0 } });

  // ── Phase 3: employees, books, expenses, loans, advances, payroll ──
  const empDefs = [
    ['Senthil Kumar', 'Transport Manager', 'Operations', 45000, hoBranch.id],
    ['Lakshmi Priya', 'Accountant', 'Accounts', 32000, hoBranch.id],
    ['Arun Prakash', 'Fleet Executive', 'Operations', 24000, hoBranch.id],
    ['Kavitha R', 'Office Assistant', 'Administration', 15000, hoBranch.id],
    ['Muthuvel S', 'Mechanic', 'Maintenance', 21000, hoBranch.id],
    ['Deepa N', 'Fleet Executive', 'HR', 22000, hoBranch.id],
    ['Ravi Shankar', 'Fleet Executive', 'Operations', 23000, chnBranch.id],
    ['Bhuvana M', 'Office Assistant', 'Administration', 14500, chnBranch.id],
  ] as const;
  const employees = [];
  for (const [i, [name, designation, department, salary, branchId]] of empDefs.entries()) {
    employees.push(
      await prisma.employee.create({
        data: {
          companyId: C, uniqueId: `TF-EMP-${String(i + 1).padStart(5, '0')}`, employeeCode: `EMP-${String(i + 1).padStart(4, '0')}`, name, dob: new Date(Date.UTC(int(1975, 1998), int(0, 11), int(1, 27))),
          phone: `9${int(600000000, 999999999)}`, gender: /Priya|Kavitha|Deepa|Bhuvana/.test(name) ? 'FEMALE' : 'MALE', dateOfJoining: day(-int(200, 2500)), branchId,
          department, designation, category: i === 3 ? 'Contract' : 'Permanent', salaryType: 'MONTHLY', salary, bankName: 'Indian Bank', bankAccountNo: String(int(100000000, 999999999)),
          bankIfsc: 'IDIB000C032', pfNo: `TNMAS${int(100000, 999999)}`, city: branchId === hoBranch.id ? 'Coimbatore' : 'Chennai', state: 'Tamil Nadu',
        },
      }),
    );
  }
  await prisma.sequence.createMany({ data: [{ companyId: C, key: 'TF-EMP', next: employees.length + 1 }, { companyId: C, key: 'EMP', next: employees.length + 1 }] });
  for (let off = -(DAYS - 1); off <= 0; off++) {
    const d = day(off);
    const sunday = d.getUTCDay() === 0;
    for (const e of employees) {
      const r = rnd();
      await prisma.attendance.create({ data: { companyId: C, kind: 'EMPLOYEE', employeeId: e.id, date: d, code: sunday ? 'WO' : r < 0.88 ? 'P' : r < 0.93 ? 'PL' : r < 0.97 ? 'HD' : 'A' } });
    }
  }

  // Books + day book (cash & bank)
  const cash = await prisma.bankAccount.create({ data: { companyId: C, bankName: 'Cash in Hand', accountNo: 'CASH', isCash: true, openingBalance: 75000, openingDate: day(-DAYS) } });
  const bank = await prisma.bankAccount.create({ data: { companyId: C, bankName: 'Indian Bank', accountName: 'Tharai Travelss – Current A/c', accountNo: '6543210987', ifsc: 'IDIB000C032', branchName: 'Peelamedu', openingBalance: 1850000, openingDate: day(-DAYS) } });
  const dbk: any[] = [];
  for (let off = -(DAYS - 1); off <= 0; off++) {
    const d = day(off);
    if (d.getUTCDay() === 1) for (const [i, cl] of clients.entries()) dbk.push({ entryDate: d, type: 'CREDIT', category: 'Client Receipt', description: `Weekly billing – ${cl.name}`, amount: [185000, 142000, 236000][i] + int(-9000, 9000), paymentMode: 'NEFT', reference: `UTR${int(10000000, 99999999)}`, bankAccountId: bank.id });
    if (rnd() < 0.6) dbk.push({ entryDate: d, type: 'DEBIT', category: 'Toll', description: 'FASTag recharge', amount: pick([2000, 3000, 5000]), paymentMode: 'UPI', bankAccountId: bank.id });
    dbk.push({ entryDate: d, type: 'DEBIT', category: 'Driver Bata', description: 'Driver bata / food', amount: int(1200, 2600), paymentMode: 'Cash', bankAccountId: cash.id });
    if (rnd() < 0.3) dbk.push({ entryDate: d, type: 'DEBIT', category: 'Maintenance', description: pick(['Puncture repair', 'Bulb & wiper', 'Coolant top-up', 'Washing']), amount: int(300, 2500), paymentMode: 'Cash', bankAccountId: cash.id });
    if (off % 10 === 0) dbk.push({ entryDate: d, type: 'CREDIT', category: 'Other', description: 'Cash withdrawn for office use', amount: 40000, paymentMode: 'Cheque', bankAccountId: cash.id }, { entryDate: d, type: 'DEBIT', category: 'Other', description: 'Cash withdrawn for office use', amount: 40000, paymentMode: 'Cheque', bankAccountId: bank.id });
  }
  dbk.push({ entryDate: day(-(DAYS - 3)), type: 'DEBIT', category: 'Office Rent', description: 'Coimbatore HO rent', amount: 65000, paymentMode: 'NEFT', bankAccountId: bank.id });
  dbk.push({ entryDate: day(-(DAYS - 3)), type: 'DEBIT', category: 'Office Rent', description: 'Chennai branch rent', amount: 28000, paymentMode: 'NEFT', bankAccountId: bank.id });
  await prisma.dayBookEntry.createMany({ data: dbk.map((x) => ({ ...x, companyId: C })) });

  // Expense categories + expenses
  const catDefs = [['Tinkering & Painting', 'MECHANICAL'], ['Electrical', 'MECHANICAL'], ['Driver Expense', 'DRIVER'], ['Battery', 'BATTERY'], ['Services', 'MECHANICAL'], ['RTO', 'RTO'], ['Others', 'OTHERS']] as const;
  const cats = [];
  for (const [i, [name, reportGroup]] of catDefs.entries()) cats.push(await prisma.expenseCategory.create({ data: { companyId: C, name, reportGroup, sortOrder: (i + 1) * 10 } }));
  const expTypes: Record<string, string[]> = {
    'Tinkering & Painting': ['Rear bumper dent', 'Side panel painting', 'Door hinge welding'],
    Electrical: ['Headlamp wiring', 'Alternator repair', 'AC compressor relay', 'Horn replacement'],
    'Driver Expense': ['Night halt allowance', 'Food on long trip', 'Parking charges'],
    Battery: ['Battery water top-up', 'Terminal replacement'],
    Services: ['General service', 'Wheel alignment', 'Greasing'],
    RTO: ['Permit renewal fee', 'Fitness certificate fee', 'Road tax'],
    Others: ['Seat cover stitching', 'First-aid kit', 'Fire extinguisher refill'],
  };
  for (let i = 0; i < 70; i++) {
    const cat = cats[i % cats.length];
    const v = vehicles[int(0, 19)];
    const amount = cat.name === 'RTO' ? int(1500, 12000) : cat.name === 'Driver Expense' ? int(200, 900) : int(400, 9500);
    const paid = rnd() < 0.7 ? amount : rnd() < 0.5 ? Math.round(amount / 2) : 0;
    await prisma.expense.create({
      data: {
        companyId: C, categoryId: cat.id, expenseDate: day(-int(0, DAYS - 1)), vehicleId: v.id, driverId: drivers[vehicles.indexOf(v)].id, siteId: v.siteId,
        expenseType: pick(expTypes[cat.name]), amount, paidAmount: paid, paymentStatus: paid >= amount ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID', approvedBy: pick(['Senthil Kumar', 'Lakshmi Priya']),
      },
    });
  }

  // Loans: one per financed vehicle + a business loan; past EMIs paid, one left overdue
  const todayD = day(0);
  const financed = vehicles.filter((v) => v.isFinanced);
  let loanN = 0;
  const addLoan = async (data: any, overdueOne: boolean) => {
    loanN++;
    const emi = emiAmount(data.principal, data.interestPct, data.tenureMonths);
    const rows = buildSchedule(data.principal, data.interestPct, data.tenureMonths, emi, data.startDate, data.emiDueDay);
    const loan = await prisma.loan.create({ data: { ...data, companyId: C, loanUid: `LN-${String(loanN).padStart(4, '0')}`, emiAmount: emi, endDate: rows[rows.length - 1].dueDate } });
    const past = rows.filter((r) => r.dueDate < todayD);
    await prisma.emiSchedule.createMany({
      data: rows.map((r) => {
        const isPast = r.dueDate < todayD;
        const leaveOverdue = overdueOne && r.installmentNo === past.length;
        return { ...r, loanId: loan.id, status: isPast && !leaveOverdue ? ('PAID' as const) : ('DUE' as const), paidDate: isPast && !leaveOverdue ? r.dueDate : null, paidAmount: isPast && !leaveOverdue ? r.emiAmount : null, paymentRef: isPast && !leaveOverdue ? `NACH${int(100000, 999999)}` : null };
      }),
    });
  };
  for (const [i, v] of financed.entries()) {
    await addLoan(
      {
        loanType: 'Vehicle', referenceId: `${(v.financierName ?? 'FIN').split(' ')[0].toUpperCase()}/${int(100000, 999999)}`, loanFor: 'VEHICLE', vehicleId: v.id, siteId: v.siteId,
        principal: pick([1850000, 2250000, 2600000, 3100000]), interestPct: pick([9.75, 10.25, 10.75, 11.5]), tenureMonths: 60, startDate: day(-int(240, 900)), emiDueDay: pick([5, 10, 15]),
        banker: v.financierName ?? 'Sundaram Finance', accountNo: String(int(10000000, 99999999)),
      },
      i === 1,
    );
  }
  await addLoan({ loanType: 'Business', referenceId: 'IB/BL/77812', loanFor: 'OTHER', principal: 1000000, interestPct: 12, tenureMonths: 36, startDate: day(-200), emiDueDay: 20, banker: 'Indian Bank', accountNo: '7781200001', remarks: 'Working capital for new contracts' }, false);
  await prisma.sequence.create({ data: { companyId: C, key: 'LN', next: loanN + 1 } });

  // Advances (recovered through payroll)
  const advDefs = [
    { personCategory: 'DRIVER' as const, driverId: drivers[2].id, advanceType: 'Salary Advance', amount: 10000, monthlyDeduction: 2500, requestDate: day(-50) },
    { personCategory: 'DRIVER' as const, driverId: drivers[9].id, advanceType: 'Festival Advance', amount: 6000, monthlyDeduction: 2000, requestDate: day(-40) },
    { personCategory: 'DRIVER' as const, driverId: drivers[15].id, advanceType: 'Medical', amount: 15000, monthlyDeduction: 3000, requestDate: day(-10) },
    { personCategory: 'EMPLOYEE' as const, employeeId: employees[2].id, advanceType: 'Personal Loan', amount: 20000, monthlyDeduction: 4000, requestDate: day(-60) },
  ];
  for (const [i, a] of advDefs.entries()) {
    await prisma.employeeAdvance.create({
      data: { ...a, companyId: C, advanceRef: `ADV-${String(i + 1).padStart(4, '0')}`, approvalDate: a.requestDate, approvedBy: 'Senthil Kumar', recoveryStart: day(-DAYS + 1), installments: Math.ceil(a.amount / a.monthlyDeduction), paymentMode: 'UPI' },
    });
  }
  await prisma.sequence.create({ data: { companyId: C, key: 'ADV', next: advDefs.length + 1 } });

  // Payroll: default components/templates, assignments, last month's payslips (real engine)
  await seedPayrollDefaults(prisma, C);
  const tpls = await prisma.payrollTemplate.findMany({ where: { companyId: C } });
  const tplFor = (c: string) => tpls.find((t) => t.forCategory === c)!.id;
  for (const d of drivers) await prisma.salaryAssignment.create({ data: { companyId: C, category: 'DRIVER', driverId: d.id, templateId: tplFor('DRIVER'), basicMonthly: Math.round(Number(d.salary) * 0.6), effectiveFrom: day(-400) } });
  for (const e of employees) await prisma.salaryAssignment.create({ data: { companyId: C, category: 'EMPLOYEE', employeeId: e.id, templateId: tplFor('EMPLOYEE'), basicMonthly: Math.round(Number(e.salary) * 0.6), effectiveFrom: day(-400) } });
  for (const s of supervisors) await prisma.salaryAssignment.create({ data: { companyId: C, category: 'SUPERVISOR', supervisorId: s.id, templateId: tplFor('SUPERVISOR'), basicMonthly: 15000, effectiveFrom: day(-400) } });
  const pm = new Date(Date.UTC(todayD.getUTCFullYear(), todayD.getUTCMonth() - 1, 1));
  const pmMonth = pm.getUTCMonth() + 1;
  const pmYear = pm.getUTCFullYear();
  const per = periodFor(pmMonth, pmYear, 1);
  let slips = 0;
  for (const [category, list] of [['DRIVER', drivers], ['EMPLOYEE', employees], ['SUPERVISOR', supervisors]] as const) {
    for (const p of list as any[]) {
      await generate(prisma, { companyId: C, category, personId: p.id, periodStart: per.start, periodEnd: per.end, month: pmMonth, year: pmYear });
      slips++;
    }
  }
  await prisma.payslip.updateMany({ where: { companyId: C, month: pmMonth, year: pmYear }, data: { status: 'PAID' } });
  console.log(`Phase 3: ${employees.length} employees, ${dbk.length} day-book entries, 70 expenses, ${loanN} loans, ${advDefs.length} advances, ${slips} payslips for ${pmMonth}/${pmYear}`);

  // ── Phase 4: vendors, tyres, maintenance, batteries, GPS ──
  const mkVendor = (name: string, vendorType: string, phone: string, address: string) => prisma.vendor.create({ data: { companyId: C, name, vendorType, phone, address, gstin: `33AAB${int(1000, 9999)}C1Z${int(1, 9)}` } });
  const vWork = await mkVendor('Sri Balaji Auto Works', 'WORKSHOP', '9443400101', 'Ganapathy, Coimbatore');
  const vWork2 = await mkVendor('Chengai Diesel Service', 'WORKSHOP', '9443400102', 'Chengalpattu');
  const vTyre = await mkVendor('Kovai Tyres & Wheels', 'TYRE', '9443400103', 'Avinashi Road, Coimbatore');
  const vRetread = await mkVendor('Velan Retreaders', 'RETREAD', '9443400104', 'Tiruppur');
  const vBatt = await mkVendor('Power Point Batteries', 'BATTERY', '9443400105', 'Gandhipuram, Coimbatore');
  await mkVendor('Lakshmi Spares Centre', 'SPARES', '9443400106', 'Ukkadam, Coimbatore');

  const itemBus = await prisma.tyreItem.create({ data: { companyId: C, brand: 'MRF', size: '295/80 R22.5', model: 'S1R4', pattern: 'Rib' } });
  const itemBus2 = await prisma.tyreItem.create({ data: { companyId: C, brand: 'Apollo', size: '295/80 R22.5', model: 'EnduRace RA', pattern: 'Rib' } });
  const itemSmall = await prisma.tyreItem.create({ data: { companyId: C, brand: 'JK Tyre', size: '215/75 R15', model: 'Jetway', pattern: 'Lug' } });
  let tyreN = 0;
  const newTyre = async (item: any, purchase: Date, extra: any = {}) => {
    tyreN++;
    return prisma.tyre.create({
      data: {
        companyId: C, tyreUid: `TYR-${String(tyreN).padStart(4, '0')}`, tyreNumber: `${item.brand.slice(0, 2).toUpperCase()}${int(1000000, 9999999)}`, itemId: item.id, purchaseDate: purchase,
        vendorId: vTyre.id, invoiceNo: `KTW/${purchase.getUTCFullYear()}/${int(100, 999)}`, price: item === itemSmall ? 7800 : item === itemBus ? 21500 : 19800, paidAmount: item === itemSmall ? 7800 : rnd() < 0.85 ? (item === itemBus ? 21500 : 19800) : 0,
        targetKm: item === itemSmall ? 45000 : 80000, treadMm: item === itemSmall ? 9 : 16, ...extra,
      },
    });
  };
  const allPos = (wheels: number | null) => ((wheels ?? 6) >= 6 ? ['FL', 'FR', 'RLO', 'RLI', 'RRI', 'RRO', 'STEPNEY'] : ['FL', 'FR', 'RLO', 'RRO', 'STEPNEY']);
  for (const [vi, v] of vehicles.entries()) {
    const small = v.vehicleType !== 'Bus';
    for (const pos of allPos(v.noOfWheels)) {
      const fitAgo = int(30, 420);
      const fitKm = Math.max(odo[vi] - fitAgo * 120 - int(0, 3000), 1000);
      const t = await newTyre(small ? itemSmall : rnd() < 0.6 ? itemBus : itemBus2, day(-fitAgo - int(3, 20)), { status: 'IN_USE', currentVehicleId: v.id, currentPosition: pos });
      await prisma.tyreAllocation.create({ data: { companyId: C, tyreId: t.id, vehicleId: v.id, position: pos as any, allotDate: day(-fitAgo), fitmentKm: fitKm } });
      await prisma.tyre.update({ where: { id: t.id }, data: { runningKm: odo[vi] - fitKm } });
      if (pos !== 'STEPNEY') {
        const wear = Math.min((odo[vi] - fitKm) / (small ? 45000 : 80000), 0.95);
        for (let w = 0; w < 5; w++) {
          const tread = Math.round(((small ? 9 : 16) * (1 - wear) + (4 - w) * 0.1) * 10) / 10;
          const cond = tread < 4 ? 'CRITICAL' : tread < 6 ? 'POOR' : tread < 9 ? 'FAIR' : 'GOOD';
          await prisma.tyreInspection.create({ data: { companyId: C, tyreId: t.id, vehicleId: v.id, inspectDate: day(-w * 7 - (vi % 6)), odometer: odo[vi] - w * 700, treadMm: tread, pressurePsi: small ? 45 + int(-4, 3) : 110 + int(-12, 6), condition: cond as any, cost: 0 } });
        }
      }
    }
  }
  // stock, distribution, retread and scrap history
  const stock = [];
  for (let i = 0; i < 12; i++) stock.push(await newTyre(i < 9 ? itemBus : itemSmall, day(-int(5, 40))));
  for (const t of stock.slice(0, 4)) {
    await prisma.tyreDistribution.create({ data: { companyId: C, tyreId: t.id, batchRef: 'SEED0001', level: 'SITE', targetId: sites[1].id, handoverDate: day(-6), handoverBy: 'Stores – Coimbatore HO', handoverTo: 'Revathi Mohan', reason: 'Site buffer stock' } });
    await prisma.tyre.update({ where: { id: t.id }, data: { status: 'DISTRIBUTED', locationLevel: 'SITE', locationId: sites[1].id } });
  }
  const oldVeh = vehicles[3];
  for (let i = 0; i < 4; i++) {
    const t = await newTyre(itemBus, day(-700));
    const fit = odo[3] - 85000 - i * 2000;
    await prisma.tyreAllocation.create({ data: { companyId: C, tyreId: t.id, vehicleId: oldVeh.id, position: (['FL', 'FR', 'RLO', 'RRO'] as const)[i], allotDate: day(-650), fitmentKm: fit, removedAt: day(-60 + i * 5), removalKm: fit + 72000 + i * 3000, removalReason: i < 2 ? 'RETREAD' : 'SCRAP' } });
    if (i < 2) {
      const rec = i === 0;
      await prisma.tyreRetread.create({ data: { companyId: C, tyreId: t.id, vehicleId: oldVeh.id, sentDate: day(-60 + i * 5), vendorId: vRetread.id, status: rec ? 'RECEIVED' : 'SENT', receivedDate: rec ? day(-45) : null, cost: 6200, newTreadMm: rec ? 13 : null } });
      await prisma.tyre.update({ where: { id: t.id }, data: { status: rec ? 'RETREADED' : 'AT_RETREAD', retreadCount: rec ? 1 : 0, treadMm: rec ? 13 : 16, runningKm: 72000 + i * 3000 } });
    } else {
      await prisma.tyreScrap.create({ data: { companyId: C, tyreId: t.id, vehicleId: oldVeh.id, scrapDate: day(-60 + i * 5), runKm: 72000 + i * 3000, scrapKm: fit + 72000 + i * 3000, scrapValue: 900, notes: 'Sidewall cut' } });
      await prisma.tyre.update({ where: { id: t.id }, data: { status: 'SCRAPPED', runningKm: 72000 + i * 3000 } });
    }
  }
  await prisma.sequence.create({ data: { companyId: C, key: 'TYR', next: tyreN + 1 } });

  // PM rules (some due soon / overdue)
  const pmDefs = [['Engine oil change', 10000, 90], ['Greasing', 5000, 30], ['Brake check', 20000, 180]] as const;
  const pmRows: any[] = [];
  for (const [vi, v] of vehicles.entries()) {
    for (const [si, [service, ik, idays]] of pmDefs.entries()) {
      const lag = (vi + si) % 9 === 0 ? ik + int(100, 900) : (vi + si) % 5 === 0 ? ik - int(100, 450) : int(500, ik - 1500);
      const lastKm = odo[vi] - lag;
      const lastDate = day(-Math.min(Math.round(lag / 130), idays + 5));
      const nextKm = lastKm + ik;
      const nextDate = new Date(lastDate.getTime() + idays * 86400000);
      const t0 = day(0);
      const status = odo[vi] >= nextKm || t0 >= nextDate ? 'OVERDUE' : nextKm - odo[vi] <= 500 || nextDate.getTime() - t0.getTime() <= 7 * 86400000 ? 'DUE_SOON' : 'OK';
      pmRows.push(await prisma.pmRule.create({ data: { companyId: C, vehicleId: v.id, service, intervalKm: ik, intervalDays: idays, lastServiceKm: lastKm, lastServiceDate: lastDate, nextDueKm: nextKm, nextDueDate: nextDate, status } }));
    }
  }

  // Maintenance bills
  const parts = [['PART', 'Engine oil 15W40 (L)', 340], ['PART', 'Oil filter', 650], ['PART', 'Air filter', 1450], ['PART', 'Brake liner set', 3800], ['PART', 'Clutch plate', 6200], ['SERVICE', 'Greasing', 600], ['LABOUR', 'Mechanic labour', 800], ['PART', 'Fan belt', 950], ['SERVICE', 'Wheel alignment', 1200]] as const;
  for (let i = 0; i < 36; i++) {
    const vi = int(0, 19);
    const v = vehicles[vi];
    const nItems = int(1, 4);
    const items = Array.from({ length: nItems }, () => {
      const [itemType, description, rate] = pick(parts);
      const qty = description.includes('(L)') ? int(8, 14) : 1;
      return { itemType, description, qty, rate, amount: qty * rate };
    });
    const total = items.reduce((s, x) => s + x.amount, 0);
    const paid = rnd() < 0.7 ? total : rnd() < 0.5 ? Math.round(total / 2) : 0;
    const kind = items.some((x) => /oil|filter|Greasing/.test(x.description)) ? 'PREVENTIVE' : 'CORRECTIVE';
    await prisma.maintenanceBill.create({
      data: {
        companyId: C, entryDate: day(-int(0, DAYS + 20)), billNo: `SBA/${int(1000, 9999)}`, vendorId: v.siteId === sites[2].id ? vWork2.id : vWork.id, vehicleId: v.id, odometer: odo[vi] - int(0, 3000),
        kind, paymentType: paid ? pick(['Cash', 'UPI', 'NEFT']) : 'Credit', paymentStatus: paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID', total, paidAmount: paid, balanceDue: total - paid,
        items: { create: items },
      },
    });
  }

  // Incidents + job cards + warranties
  const issues = [['BREAKDOWN', 'Radiator leak, engine overheating', 'HIGH'], ['BREAKDOWN', 'Self-starter not cranking', 'MEDIUM'], ['PREDICTIVE', 'Unusual noise from rear axle', 'MEDIUM'], ['BREAKDOWN', 'Front tyre burst', 'HIGH'], ['PREDICTIVE', 'Brake pedal feels soft', 'HIGH'], ['ACCIDENT', 'Minor scrape with two-wheeler at signal', 'LOW'], ['BREAKDOWN', 'Alternator not charging', 'MEDIUM'], ['PREDICTIVE', 'AC cooling weak', 'LOW']] as const;
  const incidentRows = [];
  for (let i = 0; i < 11; i++) {
    const [nature, issue, severity] = issues[i % issues.length];
    const v = vehicles[(i * 3) % 20];
    const resolved = i < 7;
    const rep = at(day(-int(2, 80)), int(6, 19), int(0, 59));
    incidentRows.push(
      await prisma.incident.create({
        data: { companyId: C, vehicleId: v.id, nature, issue, severity, machineState: nature === 'BREAKDOWN' ? 'STOPPED' : 'RUNNING', reportedOn: rep, location: pick(['Avinashi Road', 'Tiruppur Bypass', 'GST Road', 'Saravanampatti']), status: resolved ? 'RESOLVED' : i < 9 ? 'JOB_CARD' : 'OPEN', resolvedAt: resolved ? new Date(rep.getTime() + int(3, 30) * 3600000) : null, downtimeHrs: resolved ? int(3, 30) : null },
      }),
    );
  }
  // repeat issue on the same bus → shows under "recurring issues"
  incidentRows.push(await prisma.incident.create({ data: { companyId: C, vehicleId: vehicles[0].id, nature: 'BREAKDOWN', issue: 'Radiator leak again', severity: 'HIGH', machineState: 'STOPPED', reportedOn: at(day(-9), 7, 10), location: 'Gandhipuram', status: 'RESOLVED', resolvedAt: at(day(-8), 12, 0), downtimeHrs: 29 } }));
  let jcN = 0;
  const jcStatus = ['CLOSED', 'CLOSED', 'COMPLETED', 'IN_PROGRESS', 'OPEN', 'OPEN', 'COMPLETED', 'IN_PROGRESS'] as const;
  for (let i = 0; i < 8; i++) {
    jcN++;
    const fromInc = i % 2 === 0 ? incidentRows[i] : null;
    const rule = fromInc ? null : pmRows.find((r) => r.status !== 'OK' && !r.__used);
    if (rule) rule.__used = true;
    const vehicleId = fromInc?.vehicleId ?? rule?.vehicleId ?? vehicles[i].id;
    await prisma.jobCard.create({
      data: {
        companyId: C, jobCardNo: `JC-${String(jcN).padStart(4, '0')}`, vehicleId, source: fromInc ? 'BREAKDOWN' : rule ? 'PM' : 'MANUAL', incidentId: fromInc?.id, pmRuleId: rule?.id,
        description: fromInc?.issue ?? rule?.service ?? 'General inspection', startDate: day(-int(1, 20)), endDate: ['COMPLETED', 'CLOSED'].includes(jcStatus[i]) ? day(-int(0, 1)) : null,
        odometer: odo[vehicles.findIndex((v) => v.id === vehicleId)], vendorId: vWork.id, status: jcStatus[i],
        items: { create: [{ itemType: 'PART', description: fromInc ? 'Radiator hose' : 'Engine oil 15W40 (L)', qty: fromInc ? 1 : 12, rate: fromInc ? 1650 : 340, amount: fromInc ? 1650 : 4080 }, { itemType: 'LABOUR', description: 'Mechanic labour', qty: 1, rate: 800, amount: 800 }] },
      },
    });
  }
  await prisma.sequence.create({ data: { companyId: C, key: 'JC', next: jcN + 1 } });
  for (const [vi, v] of vehicles.entries()) {
    if (Number(v.manufacturedYear) < 2022) continue;
    await prisma.warranty.create({
      data: {
        companyId: C, warrantyNo: `WR-${v.regNo.slice(-4)}-${vi}`, vehicleId: v.id, type: pick(['Vehicle', 'Engine', 'Gearbox']), provider: v.brand ?? 'OEM',
        startDate: day(-int(300, 900)), endDate: day(int(-20, 400)), coverageKm: 200000, status: 'ACTIVE',
        claims: vi % 2 ? { create: [{ claimNo: `CLM${int(1000, 9999)}`, claimDate: day(-int(20, 200)), description: 'Turbo actuator replaced', amount: 18500, approvedAmount: 18500, status: 'SETTLED' }] } : undefined,
      },
    });
  }
  await prisma.warranty.updateMany({ where: { companyId: C, endDate: { lt: day(0) } }, data: { status: 'EXPIRED' } });

  // Batteries (2 × 12 V per bus, 1 per tempo traveller) + stock + services
  let battN = 0;
  for (const [vi, v] of vehicles.entries()) {
    for (let k = 0; k < (v.vehicleType === 'Bus' ? 2 : 1); k++) {
      battN++;
      const pd = day(-int(60, 1000));
      const months = pick([24, 36]);
      const brand = pick(['Exide', 'Amaron', 'SF Sonic']);
      const cost = brand === 'Amaron' ? 11800 : 10400;
      const lastSvc = day(-int(10, 120));
      const bt = await prisma.battery.create({
        data: {
          companyId: C, brand, model: brand === 'Amaron' ? 'Hi-Life Pro 150Ah' : brand === 'Exide' ? 'Xpress 150Ah' : 'Mega 150Ah', serialNo: `${brand.slice(0, 2).toUpperCase()}${int(10000000, 99999999)}`,
          batteryType: 'Lead-acid', capacityAh: 150, voltage: 12, purchaseDate: pd, vendorId: vBatt.id, invoiceNo: `PPB/${int(100, 999)}`, cost, gstAmount: Math.round(cost * 0.28), total: cost + Math.round(cost * 0.28),
          paymentStatus: rnd() < 0.9 ? 'PAID' : 'UNPAID', warrantyMonths: months, warrantyStart: pd, warrantyEnd: new Date(Date.UTC(pd.getUTCFullYear(), pd.getUTCMonth() + months, pd.getUTCDate() - 1)),
          installationDate: pd, vehicleId: v.id, siteId: v.siteId, odometer: odo[vi] - int(10000, 90000), status: 'INSTALLED', lastServiceDate: lastSvc, nextServiceDue: new Date(lastSvc.getTime() + 90 * 86400000),
        },
      });
      await prisma.batteryService.create({ data: { companyId: C, batteryId: bt.id, vehicleId: v.id, serviceDate: lastSvc, type: 'SERVICE', details: 'Terminal cleaning, water top-up, load test OK', cost: 250, doneBy: 'Power Point Batteries' } });
    }
  }
  for (let i = 0; i < 4; i++) {
    battN++;
    const pd = day(-int(3, 25));
    await prisma.battery.create({ data: { companyId: C, brand: 'Exide', model: 'Xpress 150Ah', serialNo: `EXSTK${int(100000, 999999)}`, batteryType: 'Lead-acid', capacityAh: 150, voltage: 12, purchaseDate: pd, vendorId: vBatt.id, invoiceNo: 'PPB/999', cost: 10400, gstAmount: 2912, total: 13312, paymentStatus: 'UNPAID', warrantyMonths: 36, warrantyStart: pd, warrantyEnd: new Date(pd.getTime() + 3 * 365 * 86400000), status: 'IN_STOCK', siteId: sites[0].id, nextServiceDue: new Date(pd.getTime() + 90 * 86400000) } });
  }

  // GPS: one simulator vendor (live demo positions) + a generic push vendor; one device per vehicle
  const gpsSim = await prisma.gpsVendor.create({ data: { companyId: C, name: 'TrackNow Telematics', gstin: '33AAGFT1234K1Z2', sellerName: 'Mohan Raj', sellerPhone: '9843011122', startDate: day(-500), adapterKey: 'simulator', adapterConfig: { token: `sim-${int(100000, 999999)}` } } });
  await prisma.gpsVendor.create({ data: { companyId: C, name: 'Kovai GPS Solutions', sellerName: 'Dinesh', sellerPhone: '9843011133', startDate: day(-120), adapterKey: 'generic-json', adapterConfig: { token: `push-${int(100000000, 999999999)}` } } });
  for (const [vi, v] of [...vehicles, bowserVeh].entries()) {
    await prisma.gpsDevice.create({
      data: {
        companyId: C, vehicleId: v.id, vendorId: gpsSim.id, model: 'TN-4G Pro', simNo: `8991${int(100000000, 999999999)}`, imei: `86${String(4200000000000 + vi * 7919).padStart(13, '0')}`,
        paymentType: 'MONTHLY', amount: 350, planStart: day(-400), planEnd: day(vi === 2 ? 12 : int(60, 300)), installDate: day(-400),
      },
    });
  }
  console.log(`Phase 4: 6 vendors, ${tyreN} tyres, ${pmRows.length} PM rules, 36 bills, ${incidentRows.length} incidents, ${jcN} job cards, ${battN} batteries, ${vehicles.length + 1} GPS devices`);

  // ── Phase 5: contracts, approvals, tickets, forms, alerts, custom reports, budget plan ──
  const rent = [62000, 58000, 71000];
  for (const [i, s] of sites.entries()) {
    const sv = vehicles.filter((v) => v.siteId === s.id && v.vehicleType !== 'Bowser');
    const sr = routes.filter((r) => r.siteId === s.id);
    await prisma.contract.create({
      data: {
        companyId: C, contractNo: `CTR-${String(i + 1).padStart(4, '0')}`, clientId: clients[i].id, siteId: s.id, status: 'ACTIVE', validFrom: day(-300), validTo: day(i === 1 ? 45 : 400),
        fuelModel: i === 2 ? 'FUEL_REVISION' : 'INCLUDED', baseFuelRate: i === 2 ? 89.5 : null, baseMonthlyRent: rent[i] * sv.length, kmLimit: 3000 * sv.length, extraKmRate: 28, hourLimit: 300 * sv.length, extraHourRate: 250,
        vehicles: { create: sv.map((v) => ({ vehicleId: v.id })) }, routes: { create: sr.map((r) => ({ routeId: r.id })) },
      },
    });
  }
  await prisma.sequence.create({ data: { companyId: C, key: 'CTR', next: sites.length + 1 } });

  const managerUser = await prisma.user.findFirst({ where: { companyId: C, email: 'manager@tharai.in' } });
  const adminUser = await prisma.user.findFirst({ where: { companyId: C, roleId: admin.id } });
  const expFlow = await prisma.approvalWorkflow.create({
    data: {
      companyId: C, name: 'Expenses above ₹5,000', module: 'EXPENSE', minAmount: 5000,
      steps: { create: [{ stepNo: 1, name: 'Operations manager', approverRoleId: manager.id }, { stepNo: 2, name: 'Accounts (above ₹20,000)', approverRoleId: accountant.id, thresholdAmount: 20000 }] },
    },
  });
  await prisma.approvalWorkflow.create({ data: { companyId: C, name: 'Employee advances', module: 'ADVANCE', steps: { create: [{ stepNo: 1, name: 'Manager approval', approverRoleId: manager.id }] } } });
  await prisma.approvalWorkflow.create({ data: { companyId: C, name: 'Maintenance bills above ₹15,000', module: 'MAINTENANCE', minAmount: 15000, isActive: false, steps: { create: [{ stepNo: 1, name: 'Manager approval', approverRoleId: manager.id }] } } });
  // a few big expenses waiting for approval (as if submitted by a supervisor)
  const supUser = await prisma.user.findFirst({ where: { companyId: C, email: 'supervisor1@tharai.in' } });
  const catTP = cats.find((c) => c.name === 'Tinkering & Painting')!;
  for (const [i, amt] of [7800, 12500, 26400].entries()) {
    const v = vehicles[i];
    const e = await prisma.expense.create({ data: { companyId: C, categoryId: catTP.id, expenseDate: day(-i), vehicleId: v.id, siteId: v.siteId, expenseType: ['Side panel painting', 'Rear bumper replacement', 'Full body denting & painting'][i], amount: amt, paidAmount: 0, paymentStatus: 'UNPAID', approvalState: 'PENDING', createdById: supUser?.id } });
    await prisma.approvalRequest.create({
      data: { companyId: C, workflowId: expFlow.id, module: 'EXPENSE', event: 'CREATE', entityType: 'Expense', entityId: e.id, summary: `Tinkering & Painting · ${e.expenseType} · ₹${amt.toLocaleString('en-IN')} · ${v.regNo}`, amount: amt, currentStepNo: 1, totalSteps: amt > 20000 ? 2 : 1, status: 'PENDING', submittedById: supUser?.id ?? adminUser!.id, createdAt: at(day(-i), 11, 0) },
    });
  }

  const ticketDefs = [
    ['FLEET_INCIDENT', 'COMPLAINT', 'Late arrival', 'Bus reached campus 25 minutes late', 'HIGH', 'RESOLVED', 'RESOLVED'],
    ['FLEET_INCIDENT', 'COMPLAINT', 'AC not working', 'AC not cooling on evening drop', 'MEDIUM', 'INVESTIGATING', 'IN_PROGRESS'],
    ['FLEET_INCIDENT', 'COMPLAINT', 'Driver behaviour', 'Rash driving reported by staff', 'CRITICAL', 'ASSIGNED', 'IN_PROGRESS'],
    ['FLEET_INCIDENT', 'COMPLAINT', 'Cleanliness', 'Seats not cleaned before pickup', 'LOW', 'REPORTED', 'OPEN'],
    ['FLEET_INCIDENT', 'COMPLAINT', 'Route deviation', 'Bus skipped Hope College stop', 'MEDIUM', 'RESOLVED', 'CLOSED'],
    ['SOFTWARE_ISSUE', 'TECHNICAL', 'App bug', 'Fuel entry form shows wrong site for driver', 'MEDIUM', 'REPORTED', 'OPEN'],
    ['SOFTWARE_ISSUE', 'TECHNICAL', 'Data correction', 'Wrong odometer entered on trip — please correct', 'LOW', 'RESOLVED', 'RESOLVED'],
  ] as const;
  for (const [i, [classification, category, incidentType, subject, priority, stage, status]] of ticketDefs.entries()) {
    const v = vehicles[(i * 4) % 20];
    const created = at(day(-int(1, 25)), int(8, 19), int(0, 59));
    const closed = ['RESOLVED', 'CLOSED'].includes(status) ? new Date(created.getTime() + int(3, 60) * 3600000) : null;
    const tk = await prisma.ticket.create({
      data: {
        companyId: C, ticketNo: `TKT-${String(i + 1).padStart(4, '0')}`, classification, category, incidentType, reportFor: classification === 'SOFTWARE_ISSUE' ? 'Software' : 'Vehicle', vehicleId: classification === 'SOFTWARE_ISSUE' ? null : v.id,
        driverId: classification === 'SOFTWARE_ISSUE' ? null : drivers[(i * 4) % 20].id, routeId: v.routeId, subject, description: subject + '. Reported by the client transport coordinator.', priority, workflowStage: stage, status,
        occurredAt: created, createdAt: created, closedAt: closed, createdById: supUser?.id,
      },
    });
    await prisma.ticketComment.create({ data: { ticketId: tk.id, authorId: managerUser!.id, body: status === 'OPEN' ? 'Noted — checking with the site supervisor.' : 'Spoke to the driver and the client; corrective action taken.', createdAt: new Date(created.getTime() + 3600000) } });
  }
  await prisma.sequence.create({ data: { companyId: C, key: 'TKT', next: ticketDefs.length + 1 } });

  await prisma.formTemplate.createMany({
    data: [
      { companyId: C, name: 'Pre-trip vehicle checklist', event: 'TRIP_START', fields: [{ key: 'tyres_ok', label: 'Tyres look OK', type: 'checkbox', required: true }, { key: 'first_aid', label: 'First-aid kit present', type: 'checkbox', required: true }, { key: 'fuel_level', label: 'Fuel level', type: 'select', required: true, options: ['Full', '3/4', '1/2', '1/4', 'Reserve'] }, { key: 'dashboard_photo', label: 'Dashboard photo (odometer)', type: 'photo', required: false }] },
      { companyId: C, name: 'Trip end report', event: 'TRIP_END', fields: [{ key: 'passengers', label: 'Passengers carried', type: 'number', required: true }, { key: 'issues', label: 'Any issue on the trip', type: 'text', required: false }, { key: 'location', label: 'End location', type: 'gps', required: false }] },
      { companyId: C, name: 'Fuel bill capture', event: 'FUEL', isActive: false, fields: [{ key: 'bill_photo', label: 'Bill photo', type: 'photo', required: true }, { key: 'pump_signature', label: 'Pump attendant signature', type: 'signature', required: false }] },
    ],
  });

  for (const r of DEFAULT_ALERT_RULES) {
    await prisma.alertRule.create({
      data: {
        companyId: C, key: r.key, group: r.group as any, name: r.name, daysBefore: r.daysBefore, repeatEveryDays: r.repeatEveryDays ?? null, ageThresholdYears: r.ageThresholdYears ?? null,
        sendSms: r.group === 'DOCUMENT_EXPIRY', sendWhatsapp: r.group === 'DOCUMENT_EXPIRY', sendEmail: ['LOAN_EMI', 'MAINTENANCE'].includes(r.group), phones: '9842000001, 9842000002', emails: 'tours@tharai.in',
      },
    });
  }

  await prisma.customReport.createMany({
    data: [
      { companyId: C, name: 'Fuel cost by vehicle', module: 'fuel-entries', definition: { fields: ['vehicleId', 'qty', 'cost'], filters: [], groupBy: 'vehicleId', aggregates: [{ field: 'qty', fn: 'sum' }, { field: 'cost', fn: 'sum' }, { field: 'mileage', fn: 'avg' }] }, createdById: adminUser!.id },
      { companyId: C, name: 'Unpaid expenses', module: 'expenses', definition: { fields: ['expenseDate', 'categoryId', 'vehicleId', 'expenseType', 'amount', 'remainingAmount'], filters: [{ field: 'paymentStatus', op: 'ne', value: 'Paid' }] }, createdById: adminUser!.id },
    ],
  });
  await prisma.budgetPlan.create({ data: { companyId: C, name: 'Operating budget', month: day(0).getUTCMonth() + 1, year: day(0).getUTCFullYear(), status: 'DRAFT' } });
  console.log('Phase 5: 3 contracts, 3 approval workflows (3 pending requests), 7 tickets, 3 form templates, 10 alert rules, 2 custom reports, 1 budget plan');

  // ── Traffic challans ──
  const offences = [['Over speeding', 2000], ['No seat belt', 1000], ['No parking', 500], ['Signal jump', 1000]] as const;
  for (let i = 0; i < 8; i++) {
    const v = vehicles[int(0, 19)];
    const [offence, amount] = offences[i % 4];
    await prisma.trafficChallan.create({
      data: {
        companyId: C, challanNo: `TN${int(1000000, 9999999)}${i}`, vehicleId: v.id, vehicleRegNo: v.regNo, challanDate: at(day(-int(5, 120)), int(7, 20), 0),
        violator: 'Driver on duty', dlOrRc: 'RC', status: i % 3 === 0 ? 'PAID' : 'PENDING', amount, paymentSource: i % 3 === 0 ? 'Company' : null,
        offence, location: pick(['Avinashi Road, Coimbatore', 'Tiruppur Bypass', 'GST Road, Chengalpattu']),
      },
    });
  }

  console.log(`Done: ${sites.length} sites, ${routes.length} routes, ${templates.length} trip templates, ${vehicles.length + 2} vehicles (incl. bowser), ${drivers.length} drivers, ${supervisors.length} supervisors, ${tripSeq} trips, ${fuelCount} fuel fills.`);
  console.log(`Login: ${process.env.SEED_ADMIN_EMAIL || 'admin@tharai.in'} / ${process.env.SEED_ADMIN_PASSWORD || 'Tharai@123'}`);
}

async function wipe(companyId: string) {
  console.log('Removing existing sample data…');
  const where = { companyId };
  await prisma.auditLog.deleteMany({ where });
  // Phase 5
  await prisma.notificationDelivery.deleteMany({ where: { notification: { companyId } } });
  await prisma.notification.deleteMany({ where });
  await prisma.alertRule.deleteMany({ where });
  await prisma.formSubmission.deleteMany({ where });
  await prisma.formTemplate.deleteMany({ where });
  await prisma.ticketComment.deleteMany({ where: { ticket: { companyId } } });
  await prisma.ticket.deleteMany({ where });
  await prisma.approvalAction.deleteMany({ where: { request: { companyId } } });
  await prisma.approvalRequest.deleteMany({ where });
  await prisma.approvalStep.deleteMany({ where: { workflow: { companyId } } });
  await prisma.approvalWorkflow.deleteMany({ where });
  await prisma.customReport.deleteMany({ where });
  await prisma.budgetRow.deleteMany({ where: { plan: { companyId } } });
  await prisma.budgetPlan.deleteMany({ where });
  await prisma.contractVehicle.deleteMany({ where: { contract: { companyId } } });
  await prisma.contractRoute.deleteMany({ where: { contract: { companyId } } });
  await prisma.contract.deleteMany({ where });
  // Phase 4
  await prisma.gpsPosition.deleteMany({ where });
  await prisma.gpsDevice.deleteMany({ where });
  await prisma.gpsVendor.deleteMany({ where });
  await prisma.batteryService.deleteMany({ where });
  await prisma.battery.deleteMany({ where });
  await prisma.warrantyClaim.deleteMany({ where: { warranty: { companyId } } });
  await prisma.warranty.deleteMany({ where });
  await prisma.maintenanceBillItem.deleteMany({ where: { bill: { companyId } } });
  await prisma.maintenanceBill.deleteMany({ where });
  await prisma.jobCardItem.deleteMany({ where: { jobCard: { companyId } } });
  await prisma.jobCard.deleteMany({ where });
  await prisma.incident.deleteMany({ where });
  await prisma.pmRule.deleteMany({ where });
  await prisma.tyreScrap.deleteMany({ where });
  await prisma.tyreRetread.deleteMany({ where });
  await prisma.tyreInspection.deleteMany({ where });
  await prisma.tyreAllocation.deleteMany({ where });
  await prisma.tyreDistribution.deleteMany({ where });
  await prisma.tyre.deleteMany({ where });
  await prisma.tyreItem.deleteMany({ where });
  await prisma.vendor.deleteMany({ where });
  // Phase 3
  await prisma.advanceDeduction.deleteMany({ where: { advance: { companyId } } });
  await prisma.payslipLine.deleteMany({ where: { payslip: { companyId } } });
  await prisma.payslip.deleteMany({ where });
  await prisma.salaryAssignment.deleteMany({ where });
  await prisma.payrollTemplateComponent.deleteMany({ where: { template: { companyId } } });
  await prisma.payrollTemplate.deleteMany({ where });
  await prisma.payrollComponent.deleteMany({ where });
  await prisma.employeeAdvance.deleteMany({ where });
  await prisma.emiSchedule.deleteMany({ where: { loan: { companyId } } });
  await prisma.loan.deleteMany({ where });
  await prisma.expense.deleteMany({ where });
  await prisma.expenseCategory.deleteMany({ where });
  await prisma.dayBookEntry.deleteMany({ where });
  await prisma.bankAccount.deleteMany({ where });
  // Phase 2
  await prisma.fuelEntry.deleteMany({ where });
  await prisma.fuelCardTxn.deleteMany({ where });
  await prisma.bowserEntry.deleteMany({ where });
  await prisma.bowser.deleteMany({ where });
  await prisma.fuelStationSite.deleteMany({ where: { station: { companyId } } });
  await prisma.fuelStation.deleteMany({ where });
  await prisma.adBlueEntry.deleteMany({ where });
  await prisma.adBlueReturn.deleteMany({ where });
  await prisma.adBlueDistribution.deleteMany({ where });
  await prisma.adBluePurchase.deleteMany({ where });
  await prisma.attachment.deleteMany({ where });
  await prisma.attendance.deleteMany({ where });
  await prisma.trip.deleteMany({ where });
  await prisma.routeTemplate.deleteMany({ where });
  await prisma.trafficChallan.deleteMany({ where });
  await prisma.supervisorSite.deleteMany({ where: { supervisor: { companyId } } });
  await prisma.supervisor.deleteMany({ where });
  await prisma.route.updateMany({ where, data: { defaultVehicleId: null, defaultDriverId: null } });
  await prisma.driverReference.deleteMany({ where: { driver: { companyId } } });
  await prisma.driver.deleteMany({ where });
  await prisma.supportStaff.deleteMany({ where });
  await prisma.vehiclePermit.deleteMany({ where: { vehicle: { companyId } } });
  await prisma.vehicle.deleteMany({ where });
  await prisma.routePickupPoint.deleteMany({ where: { route: { companyId } } });
  await prisma.route.deleteMany({ where });
  await prisma.userScope.deleteMany({ where: { user: { companyId } } });
  await prisma.site.deleteMany({ where });
  await prisma.zone.deleteMany({ where });
  await prisma.client.deleteMany({ where });
  await prisma.employee.deleteMany({ where });
  await prisma.branch.deleteMany({ where });
  await prisma.userTableSetting.deleteMany({ where: { user: { companyId } } });
  await prisma.user.deleteMany({ where });
  await prisma.rolePermission.deleteMany({ where: { role: { companyId } } });
  await prisma.role.deleteMany({ where });
  await prisma.masterValue.deleteMany({ where });
  await prisma.sequence.deleteMany({ where });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
