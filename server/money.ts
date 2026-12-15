import { z } from "zod";

// Monid prices and wallet balances are in dollars. Receipts can also use
// integral cents or microdollars. Keep the ledger in integer microdollars.
export function micros(dollars: number): number | null {
  const amount = Math.round(dollars * 1e6);
  return Number.isSafeInteger(amount) && amount >= 0 && amount / 1e6 === dollars
    ? amount
    : null;
}
export const usd = z
  .object({
    currency: z.literal("USD"),
    value: z.number().finite().nonnegative(),
    unit: z.enum(["DOLLAR", "CENT", "MICRO_DOLLAR"]).default("DOLLAR"),
  })
  .transform(({ value, unit }) => {
    if (unit === "DOLLAR") return micros(value);
    if (!Number.isSafeInteger(value)) return null;
    const n = value * (unit === "CENT" ? 10000 : 1);
    return Number.isSafeInteger(n) ? n : null;
  });

export function reported(raw: unknown) {
  const parsed = z
    .object({
      billing: z.object({ reportedCost: z.unknown() }).nullish(),
      cost: z.unknown().optional(),
    })
    .safeParse(raw);
  if (!parsed.success) return null;
  const { cost, billing } = parsed.data;
  const amounts = [billing?.reportedCost, cost]
    .filter((v) => v != null)
    .map((v) => usd.safeParse(v).data);
  if (!amounts.length || amounts.some((n) => n !== amounts[0])) return null;
  return amounts[0] ?? null;
}
