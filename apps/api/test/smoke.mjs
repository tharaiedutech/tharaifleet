// Phase 1 API smoke test — run against a seeded, running API:  npm test
// BASE=http://localhost:3000/api/v1  (override with env BASE)
const BASE = process.env.BASE || 'http://localhost:3000/api/v1';
const ADMIN = { email: process.env.SEED_ADMIN_EMAIL || 'admin@tharai.in', password: process.env.SEED_ADMIN_PASSWORD || 'Tharai@123' };
let pass = 0;
let fail = 0;

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = raw ? await res.arrayBuffer() : await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}
async function test(name, fn) {
  try {
    await fn();
    pass++;
    console.log('  ✓', name);
  } catch (e) {
    fail++;
    console.log('  ✗', name, '—', e.message);
  }
}
/** YYYY-MM-DD of a date-only value returned by the API */
const formatDay = (v) => String(v ?? '').slice(0, 10);
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const login = async (u) => (await call('POST', '/auth/login', { body: u })).data?.accessToken;

console.log(`Smoke testing ${BASE}`);
const t = await login(ADMIN);

await test('health', async () => expect((await call('GET', '/health')).data?.ok, 'health not ok'));
await test('admin login + /auth/me', async () => {
  expect(t, 'no token');
  const me = await call('GET', '/auth/me', { token: t });
  expect(me.data.perms === 'ALL', 'admin should have ALL perms');
});
await test('bad password rejected', async () => expect((await call('POST', '/auth/login', { body: { ...ADMIN, password: 'nope' } })).status === 401, 'expected 401'));
await test('no token → 401', async () => expect((await call('GET', '/r/vehicles')).status === 401, 'expected 401'));
await test('vehicles list (21 active) + KPIs', async () => {
  const r = await call('GET', '/r/vehicles?limit=50', { token: t });
  expect(r.data.total === 21, `expected 21 active vehicles (20 buses + bowser), got ${r.data.total}`);
  expect(r.data.rows[0].age !== undefined, 'virtual age column missing');
  const k = await call('GET', '/r/vehicles/kpis', { token: t });
  expect(k.data.total === 22 && k.data.inactive === 1, `kpis wrong: ${JSON.stringify(k.data)}`);
});
await test('vehicle search by spaced reg no', async () => {
  const r = await call('GET', '/r/vehicles?search=' + encodeURIComponent('TN 37 DB'), { token: t });
  expect(r.data.total >= 1, 'search found nothing');
});
await test('inactive vehicles page', async () => expect((await call('GET', '/r/vehicles?inactive=1', { token: t })).data.total === 1, 'expected 1 inactive'));
await test('drivers list + lookup', async () => {
  expect((await call('GET', '/r/drivers', { token: t })).data.total === 20, 'expected 20 drivers');
  expect((await call('GET', '/r/sites/lookup', { token: t })).data.length === 3, 'expected 3 sites');
});
await test('vehicle validation errors are per-field', async () => {
  const r = await call('POST', '/r/vehicles', { token: t, body: { regNo: 'BAD', vehicleType: 'Bus' } });
  expect(r.status === 400 && r.data.errors?.regNo && r.data.errors?.fuelType, `got ${r.status} ${JSON.stringify(r.data)}`);
});
let zoneId;
await test('zone create → update → delete', async () => {
  const c = await call('POST', '/r/zones', { token: t, body: { code: 'Z-TST', name: 'Smoke Zone', city: 'Madurai' } });
  expect(c.status === 201, `create ${c.status} ${JSON.stringify(c.data)}`);
  zoneId = c.data.id;
  const u = await call('PATCH', `/r/zones/${zoneId}`, { token: t, body: { city: 'Trichy' } });
  expect(u.data.city === 'Trichy', 'update failed');
  const dup = await call('POST', '/r/zones', { token: t, body: { code: 'Z-TST', name: 'Dup' } });
  expect(dup.status === 409, `duplicate should be 409, got ${dup.status}`);
  expect((await call('DELETE', `/r/zones/${zoneId}`, { token: t })).status === 200, 'delete failed');
});
await test('vehicle deactivate → inactive → re-activate', async () => {
  const v = (await call('GET', '/r/vehicles?limit=1', { token: t })).data.rows[0];
  await call('POST', `/r/vehicles/${v.id}/deactivate`, { token: t, body: { reason: 'smoke test' } });
  expect((await call('GET', '/r/vehicles?inactive=1', { token: t })).data.total === 2, 'not moved to inactive');
  await call('POST', `/r/vehicles/${v.id}/activate`, { token: t });
  expect((await call('GET', '/r/vehicles', { token: t })).data.total === 21, 'not re-activated');
});
await test('Excel export, PDF export, import template', async () => {
  const x = await call('GET', '/r/vehicles/export?format=xlsx', { token: t, raw: true });
  expect(x.status === 200 && x.data.byteLength > 3000, 'xlsx export failed');
  const p = await call('GET', '/r/vehicles/export?format=pdf', { token: t, raw: true });
  expect(p.status === 200 && new TextDecoder().decode(p.data.slice(0, 4)) === '%PDF', 'pdf export failed');
  const tp = await call('GET', '/r/drivers/import/template', { token: t, raw: true });
  expect(tp.status === 200, 'template failed');
});
await test('Vahan stub fetch', async () => {
  const r = await call('GET', '/vehicles/fetch-details?regNo=TN87J4497', { token: t });
  expect(r.data.provider === 'stub' && r.data.details.regNo === 'TN 87 J 4497', JSON.stringify(r.data));
});
await test('Sarathi stub fetch', async () => {
  const r = await call('POST', '/drivers/fetch-details', { token: t, body: { licenseNo: 'TN3720150001234', dob: '1988-05-10' } });
  expect(r.data.details.status === 'ACTIVE', JSON.stringify(r.data));
});
await test('dashboard overview', async () => {
  const r = await call('GET', '/dashboard', { token: t });
  expect(r.data.utilization.vehicle.total === 21, `vehicle total ${r.data?.utilization?.vehicle?.total}`);
  expect(r.data.tripTrend.length === 7, 'trend should have 7 days');
});
await test('supervisor attendance grid', async () => {
  const month = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
  const r = await call('GET', `/attendance/grid?kind=SUPERVISOR&month=${month}`, { token: t });
  expect(r.data.rows.length === 3 && r.data.days.length >= 28, 'grid shape wrong');
});
await test('supervisor role is scoped and restricted', async () => {
  const st = await login({ email: 'supervisor1@tharai.in', password: ADMIN.password });
  expect(st, 'supervisor login failed');
  expect((await call('GET', '/r/users', { token: st })).status === 403, 'supervisor should not list users');
  const v = await call('GET', '/r/vehicles', { token: st });
  expect(v.status === 200 && v.data.total === 9, `supervisor should see only own site's 9 vehicles (8 buses + bowser), got ${v.data?.total}`);
  const far = await call('POST', '/attendance/check-in', { token: st, body: { lat: 13.0827, lng: 80.2707 } });
  expect(far.status === 400 && /m from/.test(far.data.message), 'geofence should reject far check-in');
});

// ───────────────────────── Phase 2 ─────────────────────────
console.log('Phase 2');
const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const month = today.slice(0, 7);
const created = { trips: [], fuel: [], bowser: [] };

await test('trip KPIs + list', async () => {
  const k = (await call('GET', '/r/trips/kpis', { token: t })).data;
  expect(k.total > 500 && k.km > 10000, `kpis ${JSON.stringify(k)}`);
});
await test('trip create snapshots route → start → end computes KM', async () => {
  const route = (await call('GET', '/r/routes?limit=1', { token: t })).data.rows[0];
  const veh = (await call('GET', `/r/vehicles/lookup?siteId=${route.siteId}`, { token: t })).data[0];
  const c = await call('POST', '/r/trips', { token: t, body: { tripDate: today, siteId: route.siteId, routeId: route.id, tripType: 'PICKUP', scheduledStart: new Date().toISOString(), operatedVehicleId: veh.value } });
  expect(c.status === 201, `create ${c.status} ${JSON.stringify(c.data)}`);
  created.trips.push(c.data.id);
  expect(c.data.routeCode === route.code && Number(c.data.freezeKm) === Number(route.freezeKm) && /^TRP-\d{8}-\d{4}$/.test(c.data.tripNo), 'route not snapshotted');
  expect(c.data.assignedVehicleId === veh.value, 'assigned vehicle should default to operated');
  expect((await call('POST', `/trips/${c.data.id}/start`, { token: t, body: { odometer: 500000 } })).status === 201, 'start failed');
  const bad = await call('POST', `/trips/${c.data.id}/end`, { token: t, body: { odometer: 499000 } });
  expect(bad.status === 400, 'end odometer below start should fail');
  const e = await call('POST', `/trips/${c.data.id}/end`, { token: t, body: { odometer: 500012 } });
  expect(Number(e.data.odometerKm) === 12 && Number(e.data.billingKm) === Math.max(12, Number(route.freezeKm)), `km ${e.data.odometerKm}/${e.data.billingKm}`);
});
await test('route from another site is rejected', async () => {
  const sites = (await call('GET', '/r/sites/lookup', { token: t })).data;
  const route = (await call('GET', `/r/routes?siteId=${sites[0].value}&limit=1`, { token: t })).data.rows[0];
  const r = await call('POST', '/r/trips', { token: t, body: { tripDate: today, siteId: sites[1].value, routeId: route.id, tripType: 'DROP', scheduledStart: new Date().toISOString() } });
  expect(r.status === 400 && r.data.errors?.routeId, `got ${r.status}`);
});
await test('schedule from template, then skip duplicates', async () => {
  const tpl = (await call('GET', '/r/route-templates?limit=1', { token: t })).data.rows[0];
  const d = new Date(Date.now() + 330 * 60000 + 40 * 86400000).toISOString().slice(0, 10);
  const body = { templateIds: [tpl.id], from: d, to: d, weekdays: [0, 1, 2, 3, 4, 5, 6], skipExisting: true };
  const a = (await call('POST', '/trips/schedule', { token: t, body })).data;
  const b = (await call('POST', '/trips/schedule', { token: t, body })).data;
  expect(a.created === 1 && b.created === 0 && b.skipped === 1, `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  const plan = (await call('GET', `/trips/planning?date=${d}`, { token: t })).data;
  created.trips.push(...plan.filter((x) => x.templateId === tpl.id).map((x) => x.id));
});
await test('daily planning, trip calendar, trip dashboard', async () => {
  expect((await call('GET', `/trips/planning?date=${today}`, { token: t })).data.length > 10, 'planning empty');
  const cal = (await call('GET', `/trips/calendar?month=${month}`, { token: t })).data;
  expect(cal.rows.length >= 20 && cal.rows.some((r) => Object.values(r.cells).some((c) => c.code === 'TRIPS_ENDED')), 'calendar has no operated days');
  const from = new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10);
  const dash = (await call('GET', `/trips/dashboard?from=${from}&to=${today}`, { token: t })).data;
  expect(dash.kpis.totalTrips.value > 100 && dash.kpis.totalTrips.prev > 100 && dash.topVehicles.length, 'dashboard empty');
});
await test('fuel entry: cost, payment status and mileage are calculated', async () => {
  const last = (await call('GET', '/r/fuel-entries?limit=1&f.source=STATION', { token: t })).data.rows[0];
  const odo = Number(last.odometer) + 405;
  const r = await call('POST', '/r/fuel-entries', {
    token: t,
    body: { source: 'STATION', stationId: last.stationId, entryDate: new Date().toISOString(), vehicleId: last.vehicleId, fuelType: 'DIESEL', odometer: odo, qty: 90, rate: 90, paidAmount: 4000, isFullTank: true },
  });
  expect(r.status === 201, `${r.status} ${JSON.stringify(r.data)}`);
  created.fuel.push(r.data.id);
  expect(Number(r.data.cost) === 8100 && r.data.paymentStatus === 'PARTIAL' && Number(r.data.mileage) === 4.5 && r.data.remainingAmount === 4100, JSON.stringify({ c: r.data.cost, p: r.data.paymentStatus, m: r.data.mileage, rem: r.data.remainingAmount }));
  const back = await call('POST', '/r/fuel-entries', { token: t, body: { source: 'STATION', entryDate: new Date().toISOString(), vehicleId: last.vehicleId, fuelType: 'DIESEL', odometer: odo - 1000, qty: 10, rate: 90 } });
  expect(back.status === 400 && back.data.errors?.odometer, 'lower odometer should fail');
});
await test('bowser: stock shown, overdraw blocked', async () => {
  const stock = (await call('GET', '/fuel/bowser-stock', { token: t })).data;
  expect(stock.length === 1 && stock[0].balance > 0, 'no bowser stock');
  const v = (await call('GET', '/r/vehicles/lookup', { token: t })).data[0];
  const r = await call('POST', '/r/fuel-entries', { token: t, body: { source: 'BOWSER', bowserId: stock[0].id, entryDate: new Date().toISOString(), vehicleId: v.value, fuelType: 'DIESEL', qty: stock[0].balance + 100, rate: 90 } });
  expect(r.status === 400 && /left/.test(r.data.message), `got ${r.status} ${r.data.message}`);
});
await test('fuel dashboard + mileage report', async () => {
  const from = today.slice(0, 8) + '01';
  const d = (await call('GET', `/fuel/dashboard?from=${from}&to=${today}`, { token: t })).data;
  expect(d.totals.qty > 0 || from === today, 'no fuel this month');
  const m = (await call('GET', `/fuel/monthly?month=${month}`, { token: t })).data;
  expect(m.rows.length >= 20, 'monthly rows missing');
});
await test('BPCL CSV import (upsert) + create fuel entries', async () => {
  const v = (await call('GET', '/r/vehicles?limit=1', { token: t })).data.rows[0];
  const csv = `Transaction Date,Product,Quantity,Rate,Amount,Vehicle Number,Station,Location,Wallet,Wallet Balance,Transaction ID\n${today.split('-').reverse().join('-')} 10:15,HSD,50,90.10,4505,${v.regNo},Smoke Station,Coimbatore,W1,10000,SMOKE-TXN-1\n`;
  const send = async () => {
    const fd = new FormData();
    fd.append('file', new Blob([csv], { type: 'text/csv' }), 'bpcl.csv');
    fd.append('provider', 'BPCL');
    return (await fetch(BASE + '/fuel/card/import', { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: fd })).json();
  };
  const a = await send();
  const b = await send();
  expect(a.created === 1 && b.updated === 1, `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  const ce = (await call('POST', '/fuel/card/create-entries', { token: t })).data;
  expect(ce.created >= 1, JSON.stringify(ce));
  const fe = (await call('GET', '/r/fuel-entries?search=SMOKE-TXN-1', { token: t })).data.rows;
  created.fuel.push(...fe.map((x) => x.id));
  const txn = (await call('GET', '/r/fuel-card?search=SMOKE-TXN-1', { token: t })).data.rows[0];
  created.card = txn?.id;
});
await test('AdBlue stock + over-distribution blocked', async () => {
  const s = (await call('GET', '/adblue/stock', { token: t })).data;
  expect(s.purchased === 2000 && s.distributed === 900 && s.remaining === 1100, JSON.stringify(s));
  const site = (await call('GET', '/r/sites/lookup', { token: t })).data[0];
  const r = await call('POST', '/r/adblue-distribution', { token: t, body: { siteId: site.value, distDate: today, maker: 'X', containers: 1, litres: 5000 } });
  expect(r.status === 400, `got ${r.status}`);
});
await test('vehicle/driver performance + attendance template', async () => {
  const p = (await call('GET', `/attendance/performance?kind=VEHICLE&month=${month}`, { token: t })).data;
  expect(p.rows.length >= 20 && p.rows[0].summary.trips >= 0, 'performance shape');
  const d = (await call('GET', `/attendance/grid?kind=DRIVER&month=${month}`, { token: t })).data;
  expect('advance' in d.rows[0], 'driver advance column missing');
  const tp = await call('GET', '/attendance/import/template?kind=DRIVER', { token: t, raw: true });
  expect(tp.status === 200, 'template failed');
});
await test('site dashboard', async () => {
  const site = (await call('GET', '/r/sites/lookup', { token: t })).data[0];
  const from = new Date(Date.parse(today) - 13 * 86400000).toISOString().slice(0, 10);
  const d = (await call('GET', `/sites/dashboard?siteId=${site.value}&from=${from}&to=${today}`, { token: t })).data;
  expect(d.vehicles.length > 0 && d.tiles.trips.value > 0, JSON.stringify(d.tiles));
});
await test('token in URL is no longer accepted', async () => {
  const r = await fetch(`${BASE}/r/vehicles?access_token=${t}`);
  expect(r.status === 401, `got ${r.status}`);
});

// ───────────────────────── Phase 3 ─────────────────────────
console.log('Phase 3');
const p3 = { expenses: [], daybook: [], loans: [], advances: [], payslips: [], components: [] };
const now = new Date(Date.now() + 330 * 60000);
const curM = now.getUTCMonth() + 1;
const curY = now.getUTCFullYear();

await test('expense: paid > amount rejected; partial status; bulk mark paid', async () => {
  const cat = (await call('GET', '/expenses/categories/summary', { token: t })).data[0];
  const bad = await call('POST', '/r/expenses', { token: t, body: { categoryId: cat.id, expenseDate: today, expenseType: 'Test', amount: 100, paidAmount: 200 } });
  expect(bad.status === 400 && bad.data.errors?.paidAmount, 'overpay should fail');
  const ok = await call('POST', '/r/expenses', { token: t, body: { categoryId: cat.id, expenseDate: today, expenseType: 'Smoke wiring', amount: 1000, paidAmount: 400 } });
  expect(ok.status === 201 && ok.data.paymentStatus === 'PARTIAL' && ok.data.remainingAmount === 600 && ok.data.billStatus === 'Pending', JSON.stringify(ok.data).slice(0, 200));
  p3.expenses.push(ok.data.id);
  const b = (await call('POST', '/expenses/payment-status', { token: t, body: { ids: [ok.data.id], status: 'PAID' } })).data;
  const after = (await call('GET', `/r/expenses/${ok.data.id}`, { token: t })).data;
  expect(b.updated === 1 && after.paymentStatus === 'PAID' && Number(after.paidAmount) === 1000, 'bulk paid failed');
});
await test('day book statement balances (opening + credits − debits = closing)', async () => {
  const from = today.slice(0, 8) + '01';
  const s1 = (await call('GET', `/daybook/statement?from=${from}&to=${today}`, { token: t })).data;
  expect(Math.abs(s1.opening + s1.credits - s1.debits - s1.closing) < 0.01, JSON.stringify({ o: s1.opening, c: s1.credits, d: s1.debits, cl: s1.closing }));
  const acct = (await call('GET', '/r/bank-accounts/lookup', { token: t })).data[0];
  const e = await call('POST', '/r/daybook', { token: t, body: { entryDate: today, type: 'CREDIT', category: 'Other', description: 'Smoke receipt', amount: 1234.5, bankAccountId: acct.value } });
  p3.daybook.push(e.data.id);
  const s2 = (await call('GET', `/daybook/statement?from=${from}&to=${today}`, { token: t })).data;
  expect(Math.abs(s2.closing - s1.closing - 1234.5) < 0.01, `closing moved by ${s2.closing - s1.closing}`);
  const banks = (await call('GET', '/r/bank-accounts', { token: t })).data.rows;
  expect(banks.every((b) => typeof b.currentBalance === 'number'), 'currentBalance missing');
});
await test('loan: EMI + schedule generated, pay in order, terms locked after payment', async () => {
  const c = await call('POST', '/r/loans', { token: t, body: { loanType: 'Business', loanFor: 'OTHER', banker: 'Smoke Bank', principal: 1000000, interestPct: 12, tenureMonths: 12, startDate: today, emiDueDay: 10 } });
  expect(c.status === 201 && Number(c.data.emiAmount) === 88849 && /^LN-\d{4}$/.test(c.data.loanUid), `${c.status} emi=${c.data.emiAmount} uid=${c.data.loanUid}`);
  p3.loans.push(c.data.id);
  const sch = (await call('GET', `/loans/${c.data.id}/schedule`, { token: t })).data;
  expect(sch.length === 12 && Number(sch[11].closingBal) === 0, `schedule ${sch.length} last=${sch[11]?.closingBal}`);
  expect((await call('POST', `/loans/emi/${sch[1].id}/pay`, { token: t, body: { paidDate: today } })).status === 400, 'out-of-order payment allowed');
  expect((await call('POST', `/loans/emi/${sch[0].id}/pay`, { token: t, body: { paidDate: today } })).status === 201, 'pay failed');
  const lock = await call('PATCH', `/r/loans/${c.data.id}`, { token: t, body: { principal: 900000 } });
  expect(lock.status === 400, 'terms should be locked');
  const l = (await call('GET', `/r/loans/${c.data.id}`, { token: t })).data;
  expect(l.paidEmis === 1 && l.pendingEmis === 11 && Math.abs(l.outstanding - Number(sch[1].openingBal)) < 1, JSON.stringify({ p: l.paidEmis, o: l.outstanding }));
  await call('POST', `/loans/emi/${sch[0].id}/unpay`, { token: t });
});
await test('loan dashboard, compare, vehicle mapping', async () => {
  const from = today.slice(0, 8) + '01';
  const d = (await call('GET', `/loans/dashboard?from=${from}&to=${today}`, { token: t })).data;
  expect(d.activeLoans >= 8 && d.overdue.count >= 1 && d.chart.length === 12, JSON.stringify({ a: d.activeLoans, o: d.overdue.count }));
  const ids = (await call('GET', '/r/loans?limit=2', { token: t })).data.rows.map((x) => x.id);
  expect((await call('GET', `/loans/compare?ids=${ids.join(',')}`, { token: t })).data.length === 2, 'compare failed');
  const m = (await call('GET', '/loans/vehicle-mapping', { token: t })).data;
  expect(m.filter((x) => x.mapped).length >= 7, 'mapping wrong');
});
await test('advance: installments computed, recovery reduces outstanding', async () => {
  const emp = (await call('GET', '/r/employees/lookup', { token: t })).data[0];
  const bad = await call('POST', '/r/advances', { token: t, body: { personCategory: 'EMPLOYEE', employeeId: emp.value, advanceType: 'Medical', requestDate: today, amount: 1000, recoveryStart: today, monthlyDeduction: 5000 } });
  expect(bad.status === 400, 'deduction > amount allowed');
  const a = await call('POST', '/r/advances', { token: t, body: { personCategory: 'EMPLOYEE', employeeId: emp.value, advanceType: 'Medical', requestDate: today, amount: 9000, recoveryStart: today, monthlyDeduction: 2000 } });
  expect(a.status === 201 && a.data.installments === 5 && a.data.outstanding === 9000, JSON.stringify(a.data).slice(0, 200));
  p3.advances.push(a.data.id);
  const r = (await call('POST', `/advances/${a.data.id}/recover`, { token: t, body: { amount: 2000, date: today } })).data;
  expect(r.outstanding === 7000, JSON.stringify(r));
});
await test('employees list + employee attendance grid', async () => {
  expect((await call('GET', '/r/employees', { token: t })).data.total === 8, 'expected 8 employees');
  const g = (await call('GET', `/attendance/grid?kind=EMPLOYEE&month=${month}`, { token: t })).data;
  expect(g.rows.length === 8, 'employee grid');
});
await test('payroll preview: lines add up, PF/ESI computed, advances deducted', async () => {
  const people = (await call('GET', '/payroll/people?category=DRIVER', { token: t })).data;
  const drv = people.find((p) => p.assignment);
  const pv = await call('POST', '/payroll/preview', { token: t, body: { category: 'DRIVER', personId: drv.id, month: curM, year: curY } });
  expect(pv.status === 201, `${pv.status} ${pv.data?.message}`);
  const L = Object.fromEntries(pv.data.lines.map((l) => [l.code, l.amount]));
  const gross = pv.data.lines.filter((l) => l.category === 'EARNING').reduce((s, l) => s + l.amount, 0);
  expect(gross === pv.data.totals.gross && pv.data.totals.net === gross - pv.data.totals.deductions, 'totals mismatch');
  expect(L.PF === Math.round(Math.min(L.BASIC + L.DA, 15000) * 0.12) && L.DA === Math.round(L.BASIC * 0.1), JSON.stringify(L));
  const adv = (await call('GET', '/r/advances?f.status=ACTIVE&personCategory=DRIVER&limit=200', { token: t })).data.rows.find((a) => a.driverId && ['NOT_REQUIRED', 'APPROVED'].includes(a.approvalState));
  if (adv) {
    const pa = (await call('POST', '/payroll/preview', { token: t, body: { category: 'DRIVER', personId: adv.driverId, month: curM, year: curY } })).data;
    expect(pa.lines.find((l) => l.code === 'ADV_REC').amount > 0, 'advance not deducted');
  }
});
await test('payroll generate → duplicate blocked → overwrite → delete', async () => {
  const drv = (await call('GET', '/payroll/people?category=DRIVER', { token: t })).data.find((p) => p.assignment);
  const body = { category: 'DRIVER', personId: drv.id, month: curM, year: curY, overwrite: true };
  const g = await call('POST', '/payroll/generate', { token: t, body });
  expect(g.status === 201 && /^PS-\d{6}-\d{4}$/.test(g.data.payslipNo), `${g.status} ${JSON.stringify(g.data)}`);
  const dup = await call('POST', '/payroll/generate', { token: t, body: { ...body, overwrite: false } });
  expect(dup.status === 400 && /already exists/.test(dup.data.message), 'duplicate allowed');
  const again = await call('POST', '/payroll/generate', { token: t, body });
  expect(again.data.payslipNo === g.data.payslipNo, 'overwrite should keep the payslip number');
  const pdf = await call('GET', `/payroll/payslips/${again.data.payslipId}/pdf`, { token: t, raw: true });
  expect(new TextDecoder().decode(pdf.data.slice(0, 4)) === '%PDF', 'payslip pdf');
  p3.payslips.push(again.data.payslipId);
  const last = (await call('POST', '/payroll/generate', { token: t, body: { ...body, month: curM === 1 ? 12 : curM - 1, year: curM === 1 ? curY - 1 : curY } }));
  expect(last.status === 400 && /paid/.test(last.data.message), 'paid payslip should not be regenerated');
});
await test('bulk payroll for supervisors', async () => {
  const b = (await call('POST', '/payroll/bulk', { token: t, body: { category: 'SUPERVISOR', month: curM, year: curY, overwrite: true } })).data;
  expect(b.generated === 3 && b.failed === 0, JSON.stringify(b));
  const slips = (await call('GET', `/r/payslips?category=SUPERVISOR&limit=50`, { token: t })).data.rows.filter((s) => s.month === curM && s.year === curY);
  p3.payslips.push(...slips.map((s) => s.id));
});
await test('payroll component formula is validated; Seed Defaults is idempotent', async () => {
  const bad = await call('POST', '/r/payroll-components', { token: t, body: { name: 'Bad', code: 'BAD_X', category: 'EARNING', method: 'FORMULA', formula: 'BASIC * (2 +' } });
  expect(bad.status === 400 && /Formula error/.test(bad.data.message), `got ${bad.status} ${bad.data.message}`);
  const sd = (await call('POST', '/payroll/components/seed-defaults', { token: t })).data;
  expect(sd.components === 0 && sd.templates === 0, JSON.stringify(sd));
});

// ───────────────────────── Phase 4 ─────────────────────────
console.log('Phase 4');
const p4 = { del: [] };
const stockTyres = async () => (await call('GET', '/r/tyres?limit=1000', { token: t })).data.rows.filter((x) => ['IN_STOCK', 'DISTRIBUTED', 'RETREADED'].includes(x.status));

await test('tyre KPIs + axle diagram fully fitted', async () => {
  const k = (await call('GET', '/r/tyres/kpis', { token: t })).data;
  expect(k.inUse > 100 && k.stock > 0, JSON.stringify(k));
  const bus = (await call('GET', '/r/vehicles?f.vehicleType=Bus&limit=1', { token: t })).data.rows[0];
  const ax = (await call('GET', `/tyres/vehicle/${bus.id}`, { token: t })).data;
  expect(ax.positions.length === 7 && ax.positions.every((p) => p.allocation), 'bus should have 7 fitted positions');
});
await test('tyre: occupied position blocked → remove → fit stock tyre → rotate', async () => {
  const bus = (await call('GET', '/r/vehicles?f.vehicleType=Bus&limit=1&page=2', { token: t })).data.rows[0];
  const ax = (await call('GET', `/tyres/vehicle/${bus.id}`, { token: t })).data;
  const odo = ax.vehicle.currentOdometer;
  const [stock] = await stockTyres();
  const busy = await call('POST', '/r/tyre-allocations', { token: t, body: { tyreId: stock.id, vehicleId: bus.id, position: 'FL', allotDate: today, fitmentKm: odo } });
  expect(busy.status === 400 && /already has tyre/.test(busy.data.message), `occupied: ${busy.status}`);
  const fl = ax.positions.find((p) => p.position === 'FL').allocation;
  expect((await call('POST', `/tyres/allocations/${fl.id}/remove`, { token: t, body: { date: today, km: odo, reason: 'PUNCTURE' } })).status === 201, 'remove failed');
  const fit = await call('POST', '/r/tyre-allocations', { token: t, body: { tyreId: stock.id, vehicleId: bus.id, position: 'FL', allotDate: today, fitmentKm: odo } });
  expect(fit.status === 201, `fit ${fit.status} ${fit.data?.message}`);
  expect((await call('GET', `/r/tyres/${stock.id}`, { token: t })).data.status === 'IN_USE', 'tyre should be in use');
  const rot = (await call('POST', '/tyres/rotate', { token: t, body: { vehicleId: bus.id, date: today, km: odo, swaps: [{ from: 'FL', to: 'FR' }] } })).data;
  expect(rot.moved === 2, JSON.stringify(rot));
  const after = (await call('GET', `/tyres/vehicle/${bus.id}`, { token: t })).data;
  expect(after.positions.find((p) => p.position === 'FR').allocation.tyre.id === stock.id, 'rotation did not swap');
});
await test('tyre: distribute, retread (sent → received), scrap; illegal moves blocked', async () => {
  const inUse = (await call('GET', '/r/tyres?status=IN_USE&limit=1', { token: t })).data.rows[0];
  const site = (await call('GET', '/r/sites/lookup', { token: t })).data[0];
  expect((await call('POST', '/tyres/distribute', { token: t, body: { tyreIds: [inUse.id], level: 'SITE', targetId: site.value, handoverDate: today } })).status === 400, 'in-use tyre distributed');
  const [a, b] = await stockTyres();
  expect((await call('POST', '/tyres/distribute', { token: t, body: { tyreIds: [a.id], level: 'SITE', targetId: site.value, handoverDate: today } })).data.distributed === 1, 'distribute failed');
  const rt = await call('POST', '/r/tyre-retreads', { token: t, body: { tyreId: a.id, sentDate: today, status: 'SENT', cost: 5000 } });
  expect(rt.status === 201 && (await call('GET', `/r/tyres/${a.id}`, { token: t })).data.status === 'AT_RETREAD', 'not at retread');
  await call('PATCH', `/r/tyre-retreads/${rt.data.id}`, { token: t, body: { status: 'RECEIVED', receivedDate: today, newTreadMm: 13 } });
  const ra = (await call('GET', `/r/tyres/${a.id}`, { token: t })).data;
  expect(ra.status === 'RETREADED' && ra.retreadCount === a.retreadCount + 1 && Number(ra.treadMm) === 13, JSON.stringify({ s: ra.status, c: ra.retreadCount }));
  expect((await call('POST', '/r/tyre-scraps', { token: t, body: { tyreId: b.id, scrapDate: today, scrapValue: 500 } })).status === 201, 'scrap failed');
  expect((await call('POST', '/r/tyre-scraps', { token: t, body: { tyreId: b.id, scrapDate: today } })).status >= 400, 'double scrap allowed');
});
await test('tyre dashboard, inspection calendar, history', async () => {
  const d = (await call('GET', '/tyres/dashboard', { token: t })).data;
  expect(d.top5.length === 5 && d.trend.length === 6 && d.condition.length === 5, 'dashboard shape');
  const c = (await call('GET', `/tyres/calendar?month=${month}`, { token: t })).data;
  expect(c.rows.length > 100 && c.rows.some((r) => Object.keys(r.cells).length), 'calendar empty');
  const ty = (await call('GET', '/r/tyres?status=IN_USE&limit=1', { token: t })).data.rows[0];
  const h = (await call('GET', `/tyres/${ty.id}/history`, { token: t })).data;
  expect(h.allocations.length >= 1 && h.runningKm >= 0, 'history');
});
await test('PM rule: interval required; serviced → OK; job card flow updates the rule', async () => {
  const v = (await call('GET', '/r/vehicles/lookup', { token: t })).data[0];
  expect((await call('POST', '/r/pm-rules', { token: t, body: { vehicleId: v.value, service: 'AC service' } })).status === 400, 'no interval accepted');
  const r = await call('POST', '/r/pm-rules', { token: t, body: { vehicleId: v.value, service: 'AC service', intervalKm: 15000, lastServiceKm: 1000, lastServiceDate: '2025-01-01' } });
  expect(r.status === 201 && r.data.status === 'OVERDUE' && Number(r.data.nextDueKm) === 16000, `${r.status} ${r.data.status}`);
  p4.del.push(['pm-rules', r.data.id]);
  const jc = (await call('POST', `/maintenance/pm/${r.data.id}/job-card`, { token: t })).data;
  expect(/^JC-\d{4}$/.test(jc.jobCardNo), 'job card no');
  p4.del.push(['job-cards', jc.id]);
  expect((await call('POST', `/maintenance/pm/${r.data.id}/job-card`, { token: t })).status === 400, 'duplicate open job card');
  expect((await call('POST', `/maintenance/jobcards/${jc.id}/status`, { token: t, body: { status: 'CLOSED' } })).status === 400, 'OPEN → CLOSED allowed');
  await call('PATCH', `/r/job-cards/${jc.id}`, { token: t, body: { items: [{ itemType: 'SERVICE', description: 'AC gas top-up', qty: 1, rate: 2500 }, { itemType: 'LABOUR', description: 'Labour', qty: 2, rate: 400 }] } });
  await call('POST', `/maintenance/jobcards/${jc.id}/status`, { token: t, body: { status: 'COMPLETED' } });
  const rule = (await call('GET', `/r/pm-rules/${r.data.id}`, { token: t })).data;
  expect(rule.status === 'OK' && formatDay(rule.lastServiceDate) === today, JSON.stringify({ s: rule.status, d: rule.lastServiceDate }));
  const vendor = (await call('GET', '/r/vendors/lookup', { token: t })).data[0];
  const bill = await call('POST', `/maintenance/jobcards/${jc.id}/bill`, { token: t, body: { vendorId: vendor.value, billNo: 'SMOKE-1', paidAmount: 1000 } });
  expect(bill.status === 201 && Number(bill.data.total) === 3300 && bill.data.paymentStatus === 'PARTIAL', `${bill.status} ${bill.data.total}`);
  p4.del.push(['maintenance-bills', bill.data.id]);
  expect((await call('POST', `/maintenance/jobcards/${jc.id}/bill`, { token: t, body: { vendorId: vendor.value } })).status === 400, 'second bill allowed');
});
await test('maintenance bill totals + overpay blocked; incident → job card → resolved', async () => {
  const v = (await call('GET', '/r/vehicles/lookup', { token: t })).data[1];
  const vendor = (await call('GET', '/r/vendors/lookup', { token: t })).data[0];
  const body = { entryDate: today, vendorId: vendor.value, vehicleId: v.value, kind: 'CORRECTIVE', paymentType: 'Cash', items: [{ itemType: 'PART', description: 'Fan belt', qty: 2, rate: 950 }] };
  expect((await call('POST', '/r/maintenance-bills', { token: t, body: { ...body, paidAmount: 5000 } })).status === 400, 'overpay accepted');
  const b = await call('POST', '/r/maintenance-bills', { token: t, body: { ...body, paidAmount: 1900 } });
  expect(Number(b.data.total) === 1900 && b.data.paymentStatus === 'PAID' && Number(b.data.balanceDue) === 0, JSON.stringify(b.data).slice(0, 160));
  p4.del.push(['maintenance-bills', b.data.id]);
  const inc = await call('POST', '/r/incidents', { token: t, body: { vehicleId: v.value, nature: 'BREAKDOWN', severity: 'HIGH', issue: 'Smoke test breakdown', reportedOn: new Date(Date.now() - 3 * 3600000).toISOString() } });
  p4.del.push(['incidents', inc.data.id]);
  const jc = (await call('POST', `/maintenance/incidents/${inc.data.id}/job-card`, { token: t })).data;
  p4.del.push(['job-cards', jc.id]);
  await call('POST', `/maintenance/jobcards/${jc.id}/status`, { token: t, body: { status: 'COMPLETED' } });
  const after = (await call('GET', `/r/incidents/${inc.data.id}`, { token: t })).data;
  expect(after.status === 'RESOLVED' && Number(after.downtimeHrs) >= 2.9, JSON.stringify({ s: after.status, d: after.downtimeHrs }));
  const md = (await call('GET', '/maintenance/dashboard', { token: t })).data;
  expect(md.upcoming.length > 0 && md.recurring.length >= 1, 'maintenance dashboard');
});
await test('battery: total + warranty end computed, max 2 per vehicle, replacement deactivates', async () => {
  const bus = (await call('GET', '/r/vehicles?f.vehicleType=Bus&limit=1', { token: t })).data.rows[0];
  const vendor = (await call('GET', '/r/vendors/lookup', { token: t })).data[0];
  const base = { brand: 'Exide', model: 'Smoke 150Ah', purchaseDate: today, vendorId: vendor.value, invoiceNo: 'SM-1', cost: 10000, gstAmount: 2800, warrantyMonths: 24, warrantyStart: '2026-01-01' };
  expect((await call('POST', '/r/batteries', { token: t, body: { ...base, serialNo: `SMK${Date.now()}`, vehicleId: bus.id } })).status === 400, '3rd battery on a bus allowed');
  const s = await call('POST', '/r/batteries', { token: t, body: { ...base, serialNo: `SMK${Date.now()}` } });
  expect(s.status === 201 && Number(s.data.total) === 12800 && formatDay(s.data.warrantyEnd) === '2027-12-31' && s.data.status === 'IN_STOCK', `${s.status} ${s.data.total} ${s.data.warrantyEnd}`);
  p4.del.push(['batteries', s.data.id]);
  await call('POST', '/r/battery-services', { token: t, body: { batteryId: s.data.id, serviceDate: today, type: 'REPLACEMENT', details: 'smoke' } });
  const after = (await call('GET', `/r/batteries/${s.data.id}`, { token: t })).data;
  expect(after.status === 'REPLACED' && after.isActive === false, JSON.stringify({ s: after.status, a: after.isActive }));
  const bd = (await call('GET', '/battery/dashboard', { token: t })).data;
  expect(bd.overview.installed >= 30, 'battery dashboard');
});
await test('GPS: feed token enforced; push ingest updates the device', async () => {
  const vendors = (await call('GET', '/r/gps-vendors', { token: t })).data.rows;
  const push = vendors.find((v) => v.adapterKey === 'generic-json');
  const bad = await fetch(`${BASE}/gps/ingest/${push.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-feed-token': 'wrong' }, body: '{}' });
  expect(bad.status === 403, `bad token ${bad.status}`);
  const imei = `99${Date.now()}`;
  const dev = await call('POST', '/r/gps-devices', { token: t, body: { vendorId: push.id, imei, paymentType: 'MONTHLY', amount: 300 } });
  p4.del.push(['gps-devices', dev.data.id]);
  const r = await (await fetch(`${BASE}/gps/ingest/${push.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-feed-token': push.feedToken }, body: JSON.stringify([{ imei, lat: 11.02, lng: 76.96, speed: 30, ts: Date.now() }, { imei: 'unknown1', lat: 11, lng: 76 }]) })).json();
  expect(r.accepted === 1 && r.unknownImei.includes('unknown1'), JSON.stringify(r));
  const d = (await call('GET', `/r/gps-devices/${dev.data.id}`, { token: t })).data;
  expect(d.online === 'Online' && Number(d.lastSpeed) === 30, JSON.stringify({ o: d.online, s: d.lastSpeed }));
});
// ───────────── Phase 5 ─────────────
const p5 = { del: [] };
const mgr = await login({ email: 'manager@tharai.in', password: ADMIN.password });
const acc = await login({ email: 'accounts@tharai.in', password: ADMIN.password });
const cat5 = (await call('GET', '/r/expense-categories?limit=1', { token: t })).data.rows[0];
const newExpense = async (amount) => {
  const r = await call('POST', '/r/expenses', { token: t, body: { categoryId: cat5.id, expenseDate: today, expenseType: 'Smoke approval', amount, paidAmount: 0 } });
  p5.del.push(['expenses', r.data.id]);
  return r.data;
};
const reqFor = async (id) => (await call('GET', `/approvals/for/Expense/${id}`, { token: t })).data[0];
await test('approvals: small expense not routed; ≥ ₹5,000 → pending → manager approves', async () => {
  const small = await newExpense(1200);
  expect(!(await reqFor(small.id)), 'small expense got a request');
  const e = await newExpense(8000);
  const r = await reqFor(e.id);
  expect(r && r.status === 'PENDING' && r.progress === '0/1', JSON.stringify(r));
  expect((await call('GET', `/r/expenses/${e.id}`, { token: t })).data.approvalState === 'PENDING', 'entity not pending');
  const mine = (await call('GET', '/approvals/pending', { token: mgr })).data;
  expect(mine.some((x) => x.id === r.id && x.canAct), 'manager cannot see it');
  const accSees = (await call('GET', '/approvals/pending', { token: acc })).data;
  expect(!accSees.some((x) => x.id === r.id), 'accountant sees step-1 request');
  const d = await call('POST', `/approvals/${r.id}/decide`, { token: mgr, body: { decision: 'APPROVED' } });
  expect(d.data.status === 'APPROVED', JSON.stringify(d.data));
  expect((await call('GET', `/r/expenses/${e.id}`, { token: t })).data.approvalState === 'APPROVED', 'entity not approved');
});
await test('approvals: > ₹20,000 needs manager then accountant; reject needs a comment', async () => {
  const e = await newExpense(25000);
  const r = await reqFor(e.id);
  expect(r.progress === '0/2', r.progress);
  expect((await call('POST', `/approvals/${r.id}/decide`, { token: acc, body: { decision: 'APPROVED' } })).status === 403, 'accountant acted on step 1');
  const s1 = (await call('POST', `/approvals/${r.id}/decide`, { token: mgr, body: { decision: 'APPROVED' } })).data;
  expect(s1.status === 'PENDING', JSON.stringify(s1));
  expect((await call('POST', `/approvals/${r.id}/decide`, { token: acc, body: { decision: 'REJECTED' } })).status === 400, 'reject without comment allowed');
  const s2 = (await call('POST', `/approvals/${r.id}/decide`, { token: acc, body: { decision: 'REJECTED', comment: 'No bill attached' } })).data;
  expect(s2.status === 'REJECTED', JSON.stringify(s2));
  expect((await call('GET', `/r/expenses/${e.id}`, { token: t })).data.approvalState === 'REJECTED', 'entity not rejected');
});
await test('approvals: pending advance is not recovered by payroll', async () => {
  const drv = (await call('GET', '/r/drivers?limit=1', { token: t })).data.rows[0];
  const a = await call('POST', '/r/advances', { token: t, body: { personCategory: 'DRIVER', driverId: drv.id, advanceType: 'Medical', requestDate: today, amount: 3000, recoveryStart: today, monthlyDeduction: 1000 } });
  expect(a.status === 201, JSON.stringify(a.data));
  const adv = (await call('GET', `/r/advances/${a.data.id}`, { token: t })).data;
  expect(adv.approvalState === 'PENDING', adv.approvalState);
  const pv = (await call('POST', '/payroll/preview', { token: t, body: { category: 'DRIVER', personId: drv.id, month: curM, year: curY } })).data;
  const advLine = pv.lines?.find((l) => l.code === 'ADV_REC');
  expect(!JSON.stringify(pv).includes(adv.advanceRef) && !(advLine && Number(advLine.amount) >= 1000 && !pv.advances?.length), `pending advance deducted ${JSON.stringify(advLine)}`);
  const r = (await call('GET', `/approvals/for/EmployeeAdvance/${a.data.id}`, { token: t })).data[0];
  await call('POST', `/approvals/${r.id}/decide`, { token: mgr, body: { decision: 'REJECTED', comment: 'smoke' } });
  await call('DELETE', `/r/advances/${a.data.id}`, { token: t });
});
await test('reports: all standard reports return rows; xlsx + pdf export', async () => {
  const list = (await call('GET', '/reports', { token: t })).data;
  expect(list.length === 12, `reports ${list.length}`);
  const from = `${month}-01`;
  for (const r of list) {
    const d = await call('GET', `/reports/${r.key}?from=${from}&to=${today}`, { token: t });
    expect(d.status === 200 && Array.isArray(d.data.rows) && d.data.columns.length, `${r.key} ${d.status}`);
  }
  const pnl = (await call('GET', `/reports/pnl?from=${from}&to=${today}`, { token: t })).data;
  expect(pnl.rows.length >= 20, `pnl rows ${pnl.rows.length}`);
  const x = await call('GET', `/reports/fuel?from=${from}&to=${today}&format=xlsx`, { token: t, raw: true });
  expect(x.status === 200 && new Uint8Array(x.data)[0] === 0x50, 'xlsx');
  const pdf = await call('GET', `/reports/pnl?from=${from}&to=${today}&format=pdf`, { token: t, raw: true });
  expect(pdf.status === 200 && new TextDecoder().decode(new Uint8Array(pdf.data).slice(0, 4)) === '%PDF', 'pdf');
});
await test('custom report: filter + group + aggregate, save and reload', async () => {
  const def = { module: 'fuel-entries', fields: ['vehicleId', 'qty', 'cost'], filters: [{ field: 'qty', op: 'gt', value: 0 }], groupBy: 'vehicleId', aggregates: [{ field: 'qty', fn: 'sum' }, { field: 'cost', fn: 'sum' }] };
  const r = await call('POST', '/custom-reports/run', { token: t, body: def });
  expect(r.status === 201 || r.status === 200, `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  expect(r.data.rows.length > 0 && r.data.rows.length <= 25, `grouped rows ${r.data.rows.length}`);
  const bad = await call('POST', '/custom-reports/run', { token: t, body: { module: 'users', fields: ['email'] } });
  expect(bad.status === 400, 'users module allowed');
  const sv = await call('POST', '/custom-reports/save', { token: t, body: { name: 'Smoke fuel by bus', module: 'fuel-entries', definition: def } });
  p5.del.push(['custom-reports', sv.data.id]);
  const back = (await call('GET', `/custom-reports/${sv.data.id}/definition`, { token: t })).data;
  expect(JSON.stringify(back).includes('"groupBy":"vehicleId"'), JSON.stringify(back).slice(0, 200));
});
await test('contracts: a vehicle cannot be on two active contracts', async () => {
  const c = (await call('GET', '/r/contracts?f.status=ACTIVE&limit=1', { token: t })).data.rows[0];
  const full = (await call('GET', `/r/contracts/${c.id}`, { token: t })).data;
  expect(full.vehicleIds?.length > 0, 'contract has no vehicles');
  const r = await call('POST', '/r/contracts', { token: t, body: { clientId: c.clientId, status: 'ACTIVE', validFrom: today, fuelModel: 'CLIENT_PAID', baseMonthlyRent: 1000, title: 'Smoke clash', vehicleIds: [full.vehicleIds[0]] } });
  expect(r.status === 400 && /active contract/.test(JSON.stringify(r.data)), `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  const sum = (await call('GET', '/contracts/summary', { token: t })).data;
  expect(sum && typeof sum === 'object', 'summary');
});
await test('budget: generate rows, save, recalc, sync actuals, comparison, analytics, export', async () => {
  const plan = (await call('GET', '/r/budget-plans?limit=1', { token: t })).data.rows[0];
  const g = (await call('POST', `/budget/plans/${plan.id}/generate`, { token: t })).data;
  expect(g.created + g.skipped >= 10, JSON.stringify(g));
  const rows = (await call('GET', `/budget/plans/${plan.id}/rows`, { token: t })).data.rows;
  expect(rows.length >= 10, `rows ${rows.length}`);
  const sv = await call('PUT', `/budget/plans/${plan.id}/rows`, { token: t, body: { rows: [{ ...rows[0], billingKm: 4321 }] } });
  expect(sv.status === 200, `${sv.status} ${JSON.stringify(sv.data).slice(0, 200)}`);
  expect(sv.data.rows.find((x) => x.id === rows[0].id).billingKm == 4321, 'billingKm not saved');
  expect((await call('POST', `/budget/plans/${plan.id}/recalculate`, { token: t })).data.recalculated >= 10, 'recalc');
  expect((await call('POST', `/budget/plans/${plan.id}/sync`, { token: t })).data.synced >= 10, 'sync');
  const cmp = (await call('GET', `/budget/comparison?planId=${plan.id}&level=zone`, { token: t })).data;
  expect(cmp.level === 'zone', 'comparison');
  expect((await call('GET', `/budget/comparison?planId=${plan.id}&level=vehicle&rolling=3`, { token: t })).status === 200, 'rolling');
  const an = (await call('GET', `/budget/analytics?planId=${plan.id}`, { token: t })).data;
  expect(an.period && Array.isArray(an.lossMaking), 'analytics');
  const x = await call('GET', `/budget/plans/${plan.id}/export`, { token: t, raw: true });
  expect(x.status === 200 && new Uint8Array(x.data)[0] === 0x50, 'export');
});
await test('zone analytics: tree + drill by site', async () => {
  const z = (await call('GET', `/zones/analytics?from=${month}-01&to=${today}`, { token: t })).data;
  expect(z.tree?.length >= 1, 'tree');
  const site = (await call('GET', '/r/sites?limit=1', { token: t })).data.rows[0];
  expect((await call('GET', `/zones/analytics?from=${month}-01&to=${today}&siteId=${site.id}`, { token: t })).status === 200, 'site drill');
});
await test('tickets: TKT number, stage flow, close only after resolve, comments, summary', async () => {
  const c = await call('POST', '/r/tickets', { token: t, body: { classification: 'FLEET_INCIDENT', category: 'COMPLAINT', priority: 'LOW', subject: 'Smoke ticket', description: 'smoke' } });
  expect(c.status === 201 && /^TKT-/.test(c.data.ticketNo) && c.data.status === 'OPEN' && c.data.workflowStage === 'REPORTED', `${c.status} ${JSON.stringify(c.data).slice(0, 200)}`);
  p5.del.push(['tickets', c.data.id]);
  expect((await call('POST', `/tickets/${c.data.id}/stage`, { token: t, body: { close: true } })).status === 400, 'closed before resolve');
  await call('POST', `/tickets/${c.data.id}/stage`, { token: t, body: { stage: 'INVESTIGATING' } });
  const res = (await call('POST', `/tickets/${c.data.id}/stage`, { token: t, body: { stage: 'RESOLVED', note: 'fixed' } })).data;
  expect(res.status === 'RESOLVED', res.status);
  expect((await call('POST', `/tickets/${c.data.id}/stage`, { token: t, body: { close: true } })).data.status === 'CLOSED', 'close');
  await call('POST', `/tickets/${c.data.id}/comments`, { token: t, body: { text: 'Thanks' } });
  const cm = (await call('GET', `/tickets/${c.data.id}/comments`, { token: t })).data;
  expect(cm.length >= 4, `comments ${cm.length}`);
  const sm = (await call('GET', '/tickets/summary/all', { token: t })).data;
  expect(sm.total >= 8 && sm.byCategory.length, JSON.stringify({ total: sm.total }));
});
await test('forms: create template, active by event, submit validates required/number/select', async () => {
  const f = await call('POST', '/r/form-templates', { token: t, body: { name: `Smoke form ${Date.now()}`, event: 'TRIP_END', isActive: true, fields: [{ label: 'Cleanliness', type: 'select', required: true, options: 'Good, Bad' }, { label: 'Fuel level %', type: 'number', required: true }, { label: 'Note', type: 'text' }] } });
  expect(f.status === 201, `${f.status} ${JSON.stringify(f.data).slice(0, 200)}`);
  p5.del.push(['form-templates', f.data.id]);
  const act = (await call('GET', '/forms/active?event=TRIP_END', { token: t })).data;
  const mine = act.find((x) => x.id === f.data.id);
  expect(mine && mine.fields[1].key, 'not active');
  const [k1, k2] = [mine.fields[0].key, mine.fields[1].key];
  expect((await call('POST', `/forms/${f.data.id}/submit`, { token: t, body: { values: { [k1]: 'Good' } } })).status === 400, 'missing required accepted');
  expect((await call('POST', `/forms/${f.data.id}/submit`, { token: t, body: { values: { [k1]: 'Great', [k2]: 50 } } })).status === 400, 'bad option accepted');
  expect((await call('POST', `/forms/${f.data.id}/submit`, { token: t, body: { values: { [k1]: 'Good', [k2]: 'abc' } } })).status === 400, 'non-number accepted');
  const ok = await call('POST', `/forms/${f.data.id}/submit`, { token: t, body: { values: { [k1]: 'Good', [k2]: 75 }, entityType: 'Trip', entityId: 'x' } });
  expect(ok.status === 201, `${ok.status} ${JSON.stringify(ok.data).slice(0, 200)}`);
  const subs = (await call('GET', `/forms/${f.data.id}/submissions`, { token: t })).data;
  expect(subs.rows.length === 1 && subs.rows[0].submittedBy, 'submissions');
});
await test('alerts: run raises notifications (deduped on re-run) + stub deliveries; read flow', async () => {
  const r1 = (await call('POST', '/alerts/run', { token: t })).data;
  expect(r1 && typeof r1.notifications === 'number', JSON.stringify(r1).slice(0, 200));
  const r2 = (await call('POST', '/alerts/run', { token: t })).data;
  expect(r2.notifications === 0, `re-run created ${r2.notifications}`);
  const dl = (await call('GET', '/alerts/deliveries', { token: t })).data;
  const dRows = dl.rows ?? dl;
  expect(dRows.length > 0 && dRows.every((d) => d.status === 'SENT' || d.status === 'FAILED'), `deliveries ${dRows.length}`);
  const n = (await call('GET', '/notifications?limit=5', { token: t })).data;
  expect(n.rows.length > 0 && n.unreadCount >= 0, 'notifications');
  const unread = n.rows.find((x) => !x.readAt);
  if (unread) {
    await call('POST', `/notifications/${unread.id}/read`, { token: t });
    const n2 = (await call('GET', '/notifications?limit=5', { token: t })).data;
    expect(n2.unreadCount === n.unreadCount - 1, `unread ${n.unreadCount} → ${n2.unreadCount}`);
  }
  const ra = (await call('POST', '/notifications/read-all', { token: mgr })).data;
  expect(typeof ra.updated === 'number', 'read-all');
  expect((await call('GET', '/notifications', { token: mgr })).data.unreadCount === 0, 'manager still has unread');
});
for (const [r, id] of p5.del.reverse()) await call('DELETE', `/r/${r}/${id}`, { token: t });
console.log('  … waiting 65 s for the GPS simulator to report positions');
await new Promise((r) => setTimeout(r, 65000));
await test('GPS simulator → live tracking + track + GPS KM on trip end', async () => {
  const live = (await call('GET', '/gps/live', { token: t })).data;
  const on = live.filter((d) => d.online && d.speed > 0);
  expect(live.length >= 21 && on.length >= 10, `live ${live.length}, moving ${on.length}`);
  const tr = (await call('GET', `/gps/track?vehicleId=${on[0].vehicleId}`, { token: t })).data;
  expect(tr.points.length >= 2 && tr.km > 0, JSON.stringify({ n: tr.points.length, km: tr.km }));
  const veh = (await call('GET', `/r/vehicles/${on[0].vehicleId}`, { token: t })).data;
  const c = await call('POST', '/r/trips', { token: t, body: { tripDate: today, siteId: veh.siteId, tripType: 'PICKUP', scheduledStart: new Date(Date.now() - 5 * 60000).toISOString(), operatedVehicleId: veh.id } });
  p4.del.push(['trips', c.data.id]);
  await call('POST', `/trips/${c.data.id}/start`, { token: t, body: { at: new Date(Date.now() - 4 * 60000).toISOString() } });
  const e = (await call('POST', `/trips/${c.data.id}/end`, { token: t, body: {} })).data;
  expect(Number(e.gpsKm) > 0, `gpsKm ${e.gpsKm}`);
});

// cleanup so the test can be re-run
for (const [r, id] of p4.del.reverse()) await call('DELETE', `/r/${r}/${id}`, { token: t });
for (const id of p3.payslips) await call('DELETE', `/r/payslips/${id}`, { token: t });
for (const id of p3.expenses) await call('DELETE', `/r/expenses/${id}`, { token: t });
for (const id of p3.daybook) await call('DELETE', `/r/daybook/${id}`, { token: t });
for (const id of p3.loans) await call('DELETE', `/r/loans/${id}`, { token: t });
for (const id of p3.advances) {
  // advances with recoveries cannot be deleted through the API; close them instead
  await call('POST', `/advances/${id}/recover`, { token: t, body: { amount: 7000, date: today } });
}
for (const id of created.fuel) await call('DELETE', `/r/fuel-entries/${id}`, { token: t });
if (created.card) await call('DELETE', `/r/fuel-card/${created.card}`, { token: t });
for (const id of created.trips) await call('DELETE', `/r/trips/${id}`, { token: t });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
