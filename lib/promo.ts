import { db } from "@/db";
import { payments } from "@/db/schema";
import { and, eq, inArray, or } from "drizzle-orm";
import { normEmail, normPhone } from "@/lib/abuse";

/**
 * Promo codes. Each one: a flat amount off, only for the Monthly Pass, one use per person
 * (same email OR same phone = same person). A refunded purchase frees the code again, since
 * the discount was never actually kept.
 */
export type PromoCode = { code: string; amountOff: number; appliesTo: "monthly" };

export const PROMO_CODES: Record<string, PromoCode> = {
  TOURIST20: { code: "TOURIST20", amountOff: 20, appliesTo: "monthly" },
};

export function normPromo(raw: string | undefined | null): string {
  return (raw ?? "").replace(/\s+/g, "").toUpperCase().slice(0, 40);
}

export function findPromo(raw: string | undefined | null): PromoCode | null {
  return PROMO_CODES[normPromo(raw)] ?? null;
}

/** Price after the code; never below $1 so a misconfigured code can't make a pass free. */
export function priceAfterPromo(price: number, promo: PromoCode | null): number {
  if (!promo) return price;
  return Math.max(1, price - promo.amountOff);
}

export const PROMO_MSG = {
  invalid: "This promo code isn’t valid.",
  monthlyOnly: "This code works with the Monthly Pass only.",
  used: "This code was already used with this email or phone. It works once per person.",
} as const;

/** Has this person already bought with this code (paid, or being paid right now)? */
export async function promoAlreadyUsed(code: string, who: { email: string; phone: string }): Promise<boolean> {
  const email = normEmail(who.email);
  const phone = normPhone(who.phone);
  const ids = [eq(payments.buyerEmail, email)];
  if (phone.length === 10) ids.push(eq(payments.buyerPhone, phone));
  const rows = await db.select({ id: payments.id }).from(payments)
    .where(and(
      eq(payments.promoCode, code),
      inArray(payments.status, ["pending", "completed", "refunding"]),
      or(...ids),
    ))
    .limit(1);
  return rows.length > 0;
}
