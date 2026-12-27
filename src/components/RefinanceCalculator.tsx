import { useEffect, useState } from "react";
import type { Analysis, RefinancePlan, Verdict } from "../types";

const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const VERDICT_LABEL: Record<Verdict, string> = {
  "worth-it": "Worth it",
  marginal: "Marginal",
  "not-worth-it": "Not worth it",
};

const FIELDS: [keyof RefinancePlan, string, number][] = [
  ["balanceCents", "Balance still owed ($)", 100],
  ["currentRatePct", "Current rate (%/yr)", 1],
  ["remainingTermMonths", "Months left on current loan", 1],
  ["newRatePct", "New rate (%/yr)", 1],
  ["newTermMonths", "New loan term (months)", 1],
  ["closingCostsCents", "Closing costs ($)", 100],
  ["pointsPct", "Points (% of balance)", 1],
  ["yearsStaying", "Years you plan to stay", 1],
  ["discountRatePct", "Discount rate for NPV (%/yr)", 1],
];

export function RefinanceCalculator() {
  const [plan, setPlan] = useState<RefinancePlan | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/defaults")
      .then((r) => r.json())
      .then((d) => setPlan(d.defaultPlan))
      .catch(() => setError("Could not load defaults."));
  }, []);

  useEffect(() => {
    if (!plan) return;
    fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(plan),
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(Object.values(d.fields || {}).join("; ") || d.error);
        setAnalysis(d.analysis);
        setError("");
      })
      .catch((e) => setError(String(e.message || e)));
  }, [plan]);

  if (!plan) return <p>Loading…</p>;

  return (
    <main>
      <h1>Mortgage Refinance Break-Even Calculator</h1>
      <p>Simple vs true (balance-adjusted) break-even. Sample data only — not a loan offer or financial advice.</p>
      <form aria-label="Refinance inputs">
        {FIELDS.map(([field, label, scale]) => (
          <label key={field}>
            {label}
            <input
              type="number"
              step={scale === 100 ? "10" : "0.05"}
              value={plan[field] / scale}
              onChange={(e) =>
                setPlan({
                  ...plan,
                  [field]: scale === 100 ? Math.round(Number(e.target.value) * 100) : Number(e.target.value),
                })
              }
            />
          </label>
        ))}
      </form>
      {error && <p role="alert">{error}</p>}
      {analysis && (
        <section aria-live="polite" aria-label="Refinance results">
          <h2>
            {VERDICT_LABEL[analysis.verdict]} — save {money(analysis.monthlySavingsCents)}/month
          </h2>
          <ul>
            <li>Upfront cost: {money(analysis.upfrontCents)} (including {money(analysis.pointsCents)} in points)</li>
            <li>Simple break-even: {analysis.simpleBreakEvenMonths ?? "never"} months</li>
            <li>True break-even: {analysis.trueBreakEvenMonths ?? "never"} months</li>
            <li>
              Staying {plan.yearsStaying} years: net benefit {money(analysis.horizon.netBenefitCents)},
              NPV {money(analysis.horizon.npvCents)}
            </li>
            {analysis.keepPayment && (
              <li>
                Keep paying the old amount: debt-free in {analysis.keepPayment.payoffMonths} months,
                saving {money(analysis.keepPayment.interestSavedVsNewScheduleCents)} more interest
              </li>
            )}
          </ul>
          {analysis.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <table>
            <caption>Balance still owed at each year mark</caption>
            <thead>
              <tr><th scope="col">Year</th><th scope="col">Current loan</th><th scope="col">New loan</th></tr>
            </thead>
            <tbody>
              {analysis.yearly.map((y) => (
                <tr key={y.year}>
                  <th scope="row">Year {y.year}</th>
                  <td>{money(y.currentBalanceCents)}</td>
                  <td>{money(y.newBalanceCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>{analysis.disclaimer}</p>
        </section>
      )}
    </main>
  );
}
