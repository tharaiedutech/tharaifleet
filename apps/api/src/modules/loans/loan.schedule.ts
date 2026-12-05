/** Plain loan-schedule maths (no Nest imports) — shared by the API and the seed script. */
const r2 = (v: number) => Math.round(v * 100) / 100;

/** n-th monthly due date from the start month, on dueDay (clamped to month length) */
export function dueDate(start: Date, i: number, dueDay: number) {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + i;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(dueDay, last)));
}

/** Reducing-balance amortisation; the last installment absorbs rounding. */
export function buildSchedule(principal: number, annualPct: number, months: number, emi: number, start: Date, dueDay: number) {
  const r = annualPct / 12 / 100;
  let bal = principal;
  const rows = [];
  // first EMI falls in the month after the start date when the due day has already passed
  const offset = start.getUTCDate() >= dueDay ? 1 : 0;
  for (let i = 1; i <= months; i++) {
    const interest = r2(bal * r);
    let princ = r2(emi - interest);
    let amount = emi;
    if (i === months || princ > bal) {
      princ = r2(bal);
      amount = r2(princ + interest);
    }
    const closing = r2(bal - princ);
    rows.push({ installmentNo: i, dueDate: dueDate(start, i - 1 + offset, dueDay), openingBal: r2(bal), principal: princ, interest, emiAmount: amount, closingBal: Math.max(closing, 0) });
    bal = closing;
  }
  return rows;
}
