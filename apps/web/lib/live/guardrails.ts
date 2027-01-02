// Parse the fractional digits directly so a sub-cent cap is never rounded up.
export function parseLabBudget(usd: string): number | null {
  const match = /^0[.,]([0-9]{1,6})$/.exec(usd.trim());
  if (!match?.[1]) return null;
  const micros = Number(match[1].padEnd(6, "0"));
  return micros >= 1 && micros <= 250_000 ? micros : null;
}

export function labBudgetLabel(payload: unknown, role: string | undefined): string | null {
  if (role !== "ta" || !payload || typeof payload !== "object" || !("limits" in payload))
    return null;
  const { limits } = payload;
  if (!limits || typeof limits !== "object" || !("budgetCapMicros" in limits)) return null;
  const micros = limits.budgetCapMicros;
  if (typeof micros !== "number" || !Number.isInteger(micros) || micros < 1 || micros > 250_000)
    return null;
  const digits = String(micros).padStart(6, "0");
  return "USD 0." + digits.slice(0, 2) + digits.slice(2).replace(/0+$/, "");
}

export function unsureReason(cause?: string): string {
  switch (cause) {
    case "schema-invalid":
      return "The model response did not match the required format.";
    case "evidence-mismatch":
      return "The cited evidence did not match the submitted source.";
    case "provider-timeout":
      return "The model did not respond before the time limit.";
    case "budget-exhausted":
      return "The next request would exceed the available budget or call limit.";
    case "pricing-unknown":
      return "The checker could not estimate the cost of the request.";
    case "provider-failure":
      return "The model provider could not complete the request.";
    case "preparation-failed":
      return "The checker could not safely prepare the source for the model.";
    default:
      return "The checker could not decide this constraint. Review the submitted source.";
  }
}
