"use server";

import { headers } from "next/headers";
import { rateLimit } from "@/lib/rateLimit";
import { findPromo, promoAlreadyUsed, PROMO_MSG } from "@/lib/promo";

export type PromoCheck = { ok: true; code: string; amountOff: number } | { ok: false; error: string };

/** "Apply" button on the payment step. The real check runs again inside checkout. */
export async function checkPromoCode(input: { code: string; kind: string; email: string; phone: string }): Promise<PromoCheck> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await rateLimit(`promo:${ip}`, 15, 10 * 60 * 1000))) {
    return { ok: false, error: "Too many tries. Please wait a few minutes." };
  }
  const promo = findPromo(String(input.code ?? ""));
  if (!promo) return { ok: false, error: PROMO_MSG.invalid };
  if (input.kind !== promo.appliesTo) return { ok: false, error: PROMO_MSG.monthlyOnly };
  try {
    if (await promoAlreadyUsed(promo.code, { email: String(input.email ?? ""), phone: String(input.phone ?? "") })) {
      return { ok: false, error: PROMO_MSG.used };
    }
  } catch {
    // DB hiccup: let them continue; checkout re-checks before charging.
  }
  return { ok: true, code: promo.code, amountOff: promo.amountOff };
}
