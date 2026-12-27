"use strict";
/**
 * Mortgage Refinance Break-Even Calculator — pure core logic.
 * Sample data only; illustrative estimate, not financial advice or a loan offer.
 * Money is integer cents end to end; rates are annual percent numbers.
 */

const DEFAULT_PLAN = Object.freeze({
  balanceCents: 32000000,        // $320,000 still owed
  currentRatePct: 7.25,
  remainingTermMonths: 324,      // 27 years left on the current loan
  newRatePct: 6.0,
  newTermMonths: 360,            // fresh 30-year term
  closingCostsCents: 650000,     // $6,500
  pointsPct: 0.5,                // 0.5 point = 0.5% of balance, paid upfront
  yearsStaying: 7,
  discountRatePct: 4,            // for NPV of future savings
});

const RULES = {
  balanceCents:        { min: 100000, max: 500000000, int: true, label: "must be between $1,000 and $5,000,000" },
  currentRatePct:      { min: 0, max: 25, label: "must be between 0 and 25" },
  remainingTermMonths: { min: 1, max: 600, int: true, label: "must be between 1 and 600 months" },
  newRatePct:          { min: 0, max: 25, label: "must be between 0 and 25" },
  newTermMonths:       { min: 1, max: 600, int: true, label: "must be between 1 and 600 months" },
  closingCostsCents:   { min: 0, max: 10000000, int: true, label: "must be between $0 and $100,000" },
  pointsPct:           { min: 0, max: 5, label: "must be between 0 and 5" },
  yearsStaying:        { min: 1, max: 40, int: true, label: "must be between 1 and 40" },
  discountRatePct:     { min: 0, max: 20, label: "must be between 0 and 20" },
};

function validate(input = {}) {
  const plan = { ...DEFAULT_PLAN, ...input };
  const errors = {};
  for (const [field, rule] of Object.entries(RULES)) {
    const v = plan[field];
    if (typeof v !== "number" || !Number.isFinite(v) || v < rule.min || v > rule.max || (rule.int && !Number.isInteger(v)))
      errors[field] = rule.label;
  }
  if (Object.keys(errors).length) {
    const err = new Error("Validation failed");
    err.errors = errors;
    throw err;
  }
  return plan;
}

/** Monthly principal-and-interest payment, in cents (rounded). Zero-rate safe. */
function monthlyPaymentCents(balanceCents, annualRatePct, termMonths) {
  const r = annualRatePct / 100 / 12;
  if (r === 0) return Math.round(balanceCents / termMonths);
  return Math.round((balanceCents * r) / (1 - Math.pow(1 + r, -termMonths)));
}

/**
 * Amortize month by month. Returns rows[month] = {payment, interest, principal, balance}
 * for month 1..termMonths (balance after that month's payment). The final payment
 * is trimmed so the balance lands exactly on zero.
 */
function amortize(balanceCents, annualRatePct, termMonths, paymentCents) {
  const r = annualRatePct / 100 / 12;
  const rows = [{ payment: 0, interest: 0, principal: 0, balance: balanceCents }];
  let balance = balanceCents;
  for (let m = 1; m <= termMonths && balance > 0; m++) {
    const interest = Math.round(balance * r);
    let principal = paymentCents - interest;
    if (principal <= 0) principal = 1; // never happens for a real amortizing payment
    if (principal > balance || m === termMonths) principal = balance; // final payment settles rounding
    balance -= principal;
    rows.push({ payment: interest + principal, interest, principal, balance });
  }
  return rows;
}

function totals(rows, upToMonth) {
  let paid = 0, interest = 0;
  const n = Math.min(upToMonth, rows.length - 1);
  for (let m = 1; m <= n; m++) { paid += rows[m].payment; interest += rows[m].interest; }
  return { paidCents: paid, interestCents: interest, balanceCents: rows[n].balance };
}

function analyze(input = {}) {
  const plan = validate(input);
  const pointsCents = Math.round((plan.balanceCents * plan.pointsPct) / 100);
  const upfrontCents = plan.closingCostsCents + pointsCents;

  const currentPayment = monthlyPaymentCents(plan.balanceCents, plan.currentRatePct, plan.remainingTermMonths);
  const newPayment = monthlyPaymentCents(plan.balanceCents, plan.newRatePct, plan.newTermMonths);
  const monthlySavings = currentPayment - newPayment;

  const currentRows = amortize(plan.balanceCents, plan.currentRatePct, plan.remainingTermMonths, currentPayment);
  const newRows = amortize(plan.balanceCents, plan.newRatePct, plan.newTermMonths, newPayment);
  const horizon = Math.min(plan.yearsStaying * 12, Math.max(plan.remainingTermMonths, plan.newTermMonths));

  // Simple break-even: upfront / monthly savings (ignores balance difference).
  const simpleBreakEvenMonths = monthlySavings > 0 ? Math.ceil(upfrontCents / monthlySavings) : null;

  // True break-even: first month where cumulative payment savings, minus upfront,
  // minus the extra balance still owed on the new loan, is >= 0.
  // (If you sold that month you would repay the new, possibly higher, balance.)
  let trueBreakEvenMonths = null;
  let cumSavings = 0;
  const maxMonth = Math.max(currentRows.length, newRows.length) - 1;
  for (let m = 1; m <= maxMonth; m++) {
    const oldPay = m < currentRows.length ? currentRows[m].payment : 0;
    const newPay = m < newRows.length ? newRows[m].payment : 0;
    cumSavings += oldPay - newPay;
    const oldBal = m < currentRows.length ? currentRows[m].balance : 0;
    const newBal = m < newRows.length ? newRows[m].balance : 0;
    if (cumSavings - upfrontCents - (newBal - oldBal) >= 0) { trueBreakEvenMonths = m; break; }
  }
  if (upfrontCents === 0 && monthlySavings > 0) trueBreakEvenMonths = Math.min(trueBreakEvenMonths ?? 1, 1);

  // Horizon (sell / move after yearsStaying)
  const curH = totals(currentRows, horizon);
  const newH = totals(newRows, horizon);
  const horizonNetBenefitCents =
    (curH.paidCents - newH.paidCents) - upfrontCents - (newH.balanceCents - curH.balanceCents);

  // NPV: discount monthly savings and the horizon balance difference.
  const d = Math.pow(1 + plan.discountRatePct / 100, 1 / 12) - 1;
  let npv = -upfrontCents;
  for (let m = 1; m <= horizon; m++) {
    const oldPay = m < currentRows.length ? currentRows[m].payment : 0;
    const newPay = m < newRows.length ? newRows[m].payment : 0;
    npv += (oldPay - newPay) / Math.pow(1 + d, m);
  }
  npv -= (newH.balanceCents - curH.balanceCents) / Math.pow(1 + d, horizon);
  const npvCents = Math.round(npv);

  // Full-term totals — exposes the term-reset trap.
  const curFull = totals(currentRows, currentRows.length - 1);
  const newFull = totals(newRows, newRows.length - 1);

  // Keep-payment scenario: pay the OLD payment amount on the NEW loan.
  let keepPayment = null;
  if (monthlySavings > 0) {
    const keepRows = amortize(plan.balanceCents, plan.newRatePct, 1200, currentPayment);
    const keepTotals = totals(keepRows, keepRows.length - 1);
    keepPayment = {
      payoffMonths: keepRows.length - 1,
      interestCents: keepTotals.interestCents,
      interestSavedVsNewScheduleCents: newFull.interestCents - keepTotals.interestCents,
      interestSavedVsCurrentCents: curFull.interestCents - keepTotals.interestCents,
      monthsSoonerThanCurrent: plan.remainingTermMonths - (keepRows.length - 1),
    };
  }

  const verdict =
    monthlySavings <= 0 ? "not-worth-it"
    : trueBreakEvenMonths !== null && trueBreakEvenMonths <= horizon && npvCents > 0 ? "worth-it"
    : simpleBreakEvenMonths !== null && simpleBreakEvenMonths <= horizon ? "marginal"
    : "not-worth-it";

  const warnings = [];
  if (monthlySavings <= 0) warnings.push("The new payment is not lower than the current payment, so there is no monthly saving to recover the upfront costs.");
  if (plan.newTermMonths > plan.remainingTermMonths)
    warnings.push(`Term reset: the new loan stretches ${plan.remainingTermMonths} remaining months back out to ${plan.newTermMonths}. A lower payment can still cost more interest overall — compare the full-term interest, or keep paying the old amount.`);
  if (simpleBreakEvenMonths !== null && trueBreakEvenMonths !== null && trueBreakEvenMonths > simpleBreakEvenMonths)
    warnings.push(`Simple break-even (${simpleBreakEvenMonths} months) flatters the refinance: counting the higher balance you would still owe, true break-even is ${trueBreakEvenMonths} months.`);
  if (trueBreakEvenMonths !== null && trueBreakEvenMonths > horizon)
    warnings.push(`You plan to stay ${plan.yearsStaying} years (${horizon} months) but true break-even is ${trueBreakEvenMonths} months — you would move before it pays off.`);
  if (trueBreakEvenMonths === null && monthlySavings > 0)
    warnings.push("The refinance never breaks even on a true (balance-adjusted) basis within the loan terms.");
  if (plan.pointsPct > 0)
    warnings.push(`Points cost $${(pointsCents / 100).toLocaleString("en-US")} upfront (${plan.pointsPct}% of the balance) and are included in every break-even figure.`);

  // Yearly balance curve for chart/table (text equivalent in UI).
  const yearly = [];
  for (let y = 0; y * 12 <= maxMonth; y++) {
    const m = y * 12;
    yearly.push({
      year: y,
      currentBalanceCents: m < currentRows.length ? currentRows[m].balance : 0,
      newBalanceCents: m < newRows.length ? newRows[m].balance : 0,
    });
    if (m >= horizon && y > 0 && yearly.length > 2 && m >= Math.min(horizon, maxMonth)) {
      if (m >= horizon) break;
    }
  }

  return {
    plan, pointsCents, upfrontCents,
    currentPaymentCents: currentPayment, newPaymentCents: newPayment,
    monthlySavingsCents: monthlySavings,
    simpleBreakEvenMonths, trueBreakEvenMonths,
    horizonMonths: horizon,
    horizon: { current: curH, refinanced: newH, netBenefitCents: horizonNetBenefitCents, npvCents },
    fullTerm: {
      currentInterestCents: curFull.interestCents, newInterestCents: newFull.interestCents,
      extraInterestCents: newFull.interestCents - curFull.interestCents,
      currentPayoffMonths: currentRows.length - 1, newPayoffMonths: newRows.length - 1,
    },
    keepPayment, verdict, warnings, yearly,
    disclaimer: "Sample data only. Illustrative estimate with assumed rates and costs — not a loan offer, quote, or financial advice. Taxes, insurance, PMI, and prepayment penalties are not modelled.",
  };
}

/** One-variable sensitivity on the new rate. */
function sensitivity(input = {}) {
  const plan = validate(input);
  return [-1, -0.5, 0, 0.5, 1].map((delta) => {
    const rate = Math.round((plan.newRatePct + delta) * 100) / 100;
    if (rate < 0) return { label: `New rate ${rate}%`, newRatePct: rate, monthlySavingsCents: null, simpleBreakEvenMonths: null, trueBreakEvenMonths: null, verdict: "n/a" };
    const a = analyze({ ...plan, newRatePct: rate });
    return {
      label: delta === 0 ? `New rate ${rate}% (base)` : `New rate ${rate}% (${delta > 0 ? "+" : ""}${delta}%)`,
      newRatePct: rate,
      newPaymentCents: a.newPaymentCents,
      monthlySavingsCents: a.monthlySavingsCents,
      simpleBreakEvenMonths: a.simpleBreakEvenMonths,
      trueBreakEvenMonths: a.trueBreakEvenMonths,
      horizonNetBenefitCents: a.horizon.netBenefitCents,
      verdict: a.verdict,
    };
  });
}

/** In-memory saved scenarios (reset on restart — stated plainly). */
function createStore() {
  let nextId = 1;
  const items = [];
  return {
    list: () => items.map(({ id, name }) => ({ id, name })),
    add(name, planInput) {
      const analysis = analyze(planInput || {});
      const item = { id: nextId++, name: String(name || `Scenario ${nextId - 1}`).slice(0, 80), plan: analysis.plan, verdict: analysis.verdict };
      items.push(item);
      return item;
    },
    remove(id) {
      const i = items.findIndex((x) => x.id === Number(id));
      if (i < 0) return false;
      items.splice(i, 1);
      return true;
    },
  };
}

module.exports = { DEFAULT_PLAN, validate, monthlyPaymentCents, amortize, analyze, sensitivity, createStore };
