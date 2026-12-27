# Mortgage Refinance Break-Even Calculator

A full-stack calculator that answers one question honestly: **does refinancing actually pay off before you move — counting the balance you would still owe, not just the monthly saving?** Most refinance math stops at "closing costs ÷ monthly savings". This tool also computes the **true break-even**, the horizon net benefit and NPV, full-term interest (the term-reset trap), and what happens if you keep paying the old amount on the new loan.

Built by **Venkata Lakshmi Kothapalli** (United States) — contact: vlakshmik1106@gmail.com

> **Sample data only.** All figures are invented for learning, with assumed rates and costs. This is an illustrative estimate, not a loan offer, quote, or financial advice.

## Default example

$320,000 still owed at 7.25% with 27 years (324 months) left, refinancing to 6.0% over a fresh 30 years, $6,500 closing costs + 0.5 point ($1,600), staying 7 years:

| Measure | Value |
|---|---|
| Monthly payment (P&I) | $2,253.42 → **$1,918.56** (save **$334.86/month**) |
| Upfront cost | **$8,100** ($6,500 closing + $1,600 points) |
| Simple break-even | **25 months** ($8,100 ÷ $334.86) |
| True break-even (balance-adjusted) | **25 months** at this rate drop |
| Net benefit if you stay 7 years | **$18,290** (NPV at 4%: **$15,136**) |
| Full-term interest | $410,109 (current) vs $370,683 (new) |
| Keep paying $2,253.42 on the new loan | Debt-free in **249 months** — 75 months sooner, **$131,349** less interest than the new schedule |
| Verdict | **Worth it** — but the term-reset warning still fires |

Why true break-even matters: at a 6.5% new rate the simple math says 36 months, but counting the higher balance still owed pushes true break-even to **43 months**. At 7.0% the simple math still promises 66 months, yet true break-even **never happens** — the verdict drops to "marginal" and the tool says so plainly.

## Features

- **Both loans amortized month by month** (integer cents, final payment trimmed so the balance lands exactly on zero; principal sums exactly to the balance — tested).
- **Simple vs true break-even**: true break-even is the first month where cumulative payment savings − upfront costs − extra balance still owed ≥ 0, i.e. what happens if you sell that month.
- **Horizon analysis**: net benefit and NPV (discounted monthly savings and balance difference) for how long you actually plan to stay; moving before break-even flips the verdict.
- **Term-reset trap**: full-term interest for both loans, with a warning whenever the new term stretches the remaining term back out.
- **Keep-payment scenario**: pay the old payment amount on the new loan — payoff month, interest saved vs both schedules.
- **Rate sensitivity**: new rate ±0.5% / ±1% with saving, both break-evens, and verdict for each.
- **Honest verdicts**: worth-it / marginal / not-worth-it, with plain-language warnings (no monthly saving, points cost, move-before-payoff, never breaks even).
- **Saved scenarios** via REST API (in-memory store, resets on restart).
- **Accessible UI**: labelled inputs, `role="alert"` errors, `aria-live` results, tables with captions and scoped headers, visible focus.
- **Integer-cents money** end to end; dollar formatting only at display. Zero-rate safe.

## Tech stack

React.js · TypeScript · JavaScript · HTML5 · CSS3 · Node.js (zero-dependency REST API) · REST APIs · WCAG accessibility · Jest-style tests (Node's built-in test runner, 16 tests)

## Architecture

```mermaid
flowchart LR
    UI["Calculator UI<br/>React + TypeScript · accessible form"] --> API["POST /api/analyze<br/>Node.js REST API"]
    API -->|valid| CORE["lib/refinance.js<br/>amortize both loans · break-even · NPV"]
    API -->|invalid| ERR["400 + per-field errors"]
    CORE --> RES["Verdict<br/>worth it · marginal · not worth it"]
    CORE --> SENS["Rate sensitivity<br/>new rate ±0.5% · ±1%"]
    API --> STORE["Saved scenarios<br/>in-memory via REST API"]
```

The same diagram is in [`docs/architecture.svg`](docs/architecture.svg). One pure core (`lib/refinance.js`) is shared by the API and the tests, so UI, API, and tests can never disagree about the math. `public/index.html` is a dependency-free demo page served by the API; `src/` mirrors it in React + TypeScript.

## How to run

No install needed (zero runtime dependencies; React/TypeScript are declared for the `src/` mirror).

```bash
npm start        # http://localhost:3030  (PORT env var overrides)
npm test         # 16 tests, Node's built-in runner
```

Try the API:

```bash
curl -s localhost:3030/api/defaults
curl -s -X POST localhost:3030/api/analyze -H 'Content-Type: application/json' -d '{}'
curl -s -X POST localhost:3030/api/analyze -H 'Content-Type: application/json' \
  -d '{"newRatePct": 6.5, "yearsStaying": 3}'
curl -s -X POST localhost:3030/api/scenarios -H 'Content-Type: application/json' \
  -d '{"name": "Base refi", "plan": {}}'
```

Invalid input returns `400` with per-field errors, e.g. `{"balanceCents": 1}` → `{"error":"Validation failed","fields":{"balanceCents":"must be between $1,000 and $5,000,000"}}`.

## Honest limits

- Principal and interest only — taxes, insurance, PMI, escrow, and prepayment penalties are not modelled.
- Fixed rates and no extra principal payments except in the keep-payment scenario; no cash-out, ARM, or rate-lock modelling.
- The verdict is driven by monthly savings, true break-even vs your stay, and NPV; a shorter-term refinance that raises the payment but saves interest is reported as "not worth it" by that logic, with the interest saving shown separately so the trade-off stays visible.
- Saved scenarios are in-memory only (no database, reset on restart).
- Sample data only; not a loan offer or financial advice.
