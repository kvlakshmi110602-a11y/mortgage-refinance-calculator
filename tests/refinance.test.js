"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_PLAN, validate, monthlyPaymentCents, amortize, analyze, sensitivity, createStore } = require("../lib/refinance");

test("default payments: $320k at 7.25%/324mo vs 6%/360mo", () => {
  const a = analyze({});
  assert.equal(a.currentPaymentCents, 225342);
  assert.equal(a.newPaymentCents, 191856);
  assert.equal(a.monthlySavingsCents, 33486);
});

test("upfront includes closing costs plus points (0.5% of balance)", () => {
  const a = analyze({});
  assert.equal(a.pointsCents, 160000);
  assert.equal(a.upfrontCents, 810000);
});

test("simple break-even is ceil(upfront / monthly savings)", () => {
  const a = analyze({});
  assert.equal(a.simpleBreakEvenMonths, Math.ceil(810000 / 33486)); // 25
});

test("true break-even accounts for balance still owed (6.5% case is later than simple)", () => {
  const a = analyze({ newRatePct: 6.5 });
  assert.equal(a.simpleBreakEvenMonths, 36);
  assert.equal(a.trueBreakEvenMonths, 43);
  assert.ok(a.trueBreakEvenMonths > a.simpleBreakEvenMonths);
});

test("at 7% the simple math says 66 months but true break-even never happens", () => {
  const a = analyze({ newRatePct: 7 });
  assert.equal(a.simpleBreakEvenMonths, 66);
  assert.equal(a.trueBreakEvenMonths, null);
  assert.equal(a.verdict, "marginal");
});

test("default verdict is worth-it with positive horizon benefit and NPV", () => {
  const a = analyze({});
  assert.equal(a.verdict, "worth-it");
  assert.ok(a.horizon.netBenefitCents > 0);
  assert.ok(a.horizon.npvCents > 0);
  assert.ok(a.horizon.npvCents < a.horizon.netBenefitCents, "discounting shrinks future savings");
});

test("moving before break-even flips the verdict", () => {
  const a = analyze({ yearsStaying: 1 });
  assert.notEqual(a.verdict, "worth-it");
  assert.ok(a.warnings.some((w) => w.includes("move before it pays off")));
});

test("no monthly saving means no break-even and not-worth-it", () => {
  const a = analyze({ newRatePct: 7.25, newTermMonths: 324 });
  assert.equal(a.monthlySavingsCents, 0);
  assert.equal(a.simpleBreakEvenMonths, null);
  assert.equal(a.verdict, "not-worth-it");
  assert.equal(a.keepPayment, null);
});

test("zero-rate payment is balance / term, no division by zero", () => {
  assert.equal(monthlyPaymentCents(12000000, 0, 120), 100000);
});

test("amortization ends at exactly zero and principal sums to the balance", () => {
  const rows = amortize(DEFAULT_PLAN.balanceCents, 6, 360, monthlyPaymentCents(DEFAULT_PLAN.balanceCents, 6, 360));
  assert.equal(rows[rows.length - 1].balance, 0);
  assert.equal(rows.reduce((s, r) => s + r.principal, 0), DEFAULT_PLAN.balanceCents);
});

test("term reset is flagged even when the refinance is worth it", () => {
  const a = analyze({});
  assert.ok(a.warnings.some((w) => w.startsWith("Term reset")));
  assert.equal(a.fullTerm.newPayoffMonths, 360);
  assert.equal(a.fullTerm.currentPayoffMonths, 324);
});

test("keep-payment scenario: old payment on new loan pays off sooner, far less interest", () => {
  const a = analyze({});
  assert.equal(a.keepPayment.payoffMonths, 249);
  assert.equal(a.keepPayment.monthsSoonerThanCurrent, 75);
  assert.ok(a.keepPayment.interestSavedVsNewScheduleCents > 10000000); // > $100k
  assert.ok(a.keepPayment.interestCents < a.fullTerm.newInterestCents);
});

test("shorter new term can raise the payment yet save interest (honest trade-off)", () => {
  const a = analyze({ newTermMonths: 180 });
  assert.ok(a.newPaymentCents > a.currentPaymentCents);
  assert.ok(a.fullTerm.newInterestCents < a.fullTerm.currentInterestCents);
  assert.equal(a.verdict, "not-worth-it"); // by monthly-savings logic; interest saving shown separately
});

test("sensitivity: lower new rate saves more and breaks even sooner", () => {
  const s = sensitivity({});
  assert.equal(s.length, 5);
  assert.ok(s[0].monthlySavingsCents > s[2].monthlySavingsCents);
  assert.ok(s[0].trueBreakEvenMonths < s[2].trueBreakEvenMonths);
  assert.equal(s[4].trueBreakEvenMonths, null);
});

test("validation rejects out-of-range and non-integer fields per-field", () => {
  assert.throws(() => validate({ balanceCents: 1 }), (e) => !!e.errors.balanceCents);
  assert.throws(() => validate({ yearsStaying: 2.5 }), (e) => !!e.errors.yearsStaying);
  assert.throws(() => validate({ newRatePct: 99 }), (e) => !!e.errors.newRatePct);
});

test("saved scenarios store adds, lists, and removes", () => {
  const store = createStore();
  const item = store.add("Base refi", {});
  assert.equal(item.verdict, "worth-it");
  assert.equal(store.list().length, 1);
  assert.equal(store.remove(item.id), true);
  assert.equal(store.remove(item.id), false);
});
