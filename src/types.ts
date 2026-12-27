export interface RefinancePlan {
  balanceCents: number;
  currentRatePct: number;
  remainingTermMonths: number;
  newRatePct: number;
  newTermMonths: number;
  closingCostsCents: number;
  pointsPct: number;
  yearsStaying: number;
  discountRatePct: number;
}

export type Verdict = "worth-it" | "marginal" | "not-worth-it";

export interface Analysis {
  pointsCents: number;
  upfrontCents: number;
  currentPaymentCents: number;
  newPaymentCents: number;
  monthlySavingsCents: number;
  simpleBreakEvenMonths: number | null;
  trueBreakEvenMonths: number | null;
  horizonMonths: number;
  horizon: { netBenefitCents: number; npvCents: number };
  fullTerm: { currentInterestCents: number; newInterestCents: number; extraInterestCents: number };
  keepPayment: {
    payoffMonths: number;
    interestCents: number;
    interestSavedVsNewScheduleCents: number;
    monthsSoonerThanCurrent: number;
  } | null;
  verdict: Verdict;
  warnings: string[];
  yearly: { year: number; currentBalanceCents: number; newBalanceCents: number }[];
  disclaimer: string;
}
