"use server";

import { db } from "@/db";
import { bookings, payments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { cleanSource } from "@/lib/attribution";
import { headers } from "next/headers";
import { revalidateTag } from "next/cache";
import { getSessionById, getUpcomingSessions, isSoldOut } from "@/lib/sessions";
import { isBookingWindowOpen } from "@/lib/studioTime";
import { claimSeat, releaseSeat } from "@/lib/reserve";
import { createSquarePayment } from "@/lib/square";
import { generateManagementToken } from "@/lib/token";
import {
  sendBookingConfirmationEmail,
  sendAdminBookingNotificationEmail,
  sendMonthlyPassConfirmationEmail,
  sendAdminMonthlyPassNotificationEmail,
} from "@/lib/email";
import { rateLimit } from "@/lib/rateLimit";
import { CLASS_STATIC, MONTHLY_PASS_SESSION_COUNT, nextBookableSessions, type ClassId } from "@/lib/classes";
import { getClassSettings } from "@/lib/dal";
import { classAddress } from "@/lib/studio";
import { alertAdminError } from "@/lib/alerts";
import { sendMetaPurchase } from "@/lib/metaCapi";
import { checkoutBlockReason, afterDecline, normEmail, normPhone, LIMITS } from "@/lib/abuse";
import { verifyTurnstile } from "@/lib/turnstile";
import crypto from "crypto";
import { findPromo, priceAfterPromo, promoAlreadyUsed, PROMO_MSG } from "@/lib/promo";

/** "?from=" tag → safe short label; never blocks a payment (bad input just becomes null). */
const CheckoutSchema = z.object({
  sessionId: z.number().int().positive(),
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  email: z.string().trim().email("Enter a valid email").max(120),
  phone: z.string().trim().regex(/^[\d\s\-+()]{10,}$/, "Enter a valid phone number"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  source: z.string().max(300).optional(),
  heardFrom: z.string().trim().min(1, "Please tell us how you heard about us").max(200),
  sourceId: z.string().min(1),
  idempotencyKey: z.string().uuid(),
  turnstileToken: z.string().max(4096).optional(),
});

export type CheckoutInput = z.infer<typeof CheckoutSchema>;
export type CheckoutResult =
  | { success: true; bookingId: number; managementToken: string }
  | { success: false; error: string };

const CLASS_LABELS: Record<string, string> = { twerk: "Twerk", highheels: "High Heels" };

/** Thin wrapper so an unexpected exception (network blip, DB hiccup) surfaces as a normal
 * "try again" error instead of an unhandled 500 with no admin visibility. */
export async function createPaidBooking(input: CheckoutInput): Promise<CheckoutResult> {
  try {
    return await createPaidBookingImpl(input);
  } catch (error) {
    await alertAdminError("createPaidBooking", error);
    return { success: false, error: "Something went wrong. Please try again or contact us directly." };
  }
}

async function createPaidBookingImpl(input: CheckoutInput): Promise<CheckoutResult> {
  const hdrs = await headers();
  const ip = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await rateLimit(`checkout:${ip}`, 8, 10 * 60 * 1000))) {
    return { success: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }

  const parsed = CheckoutSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid booking details" };
  }
  const data = parsed.data;

  // Idempotency: a retried click/reload with the same key must never double-charge.
  const existingPayment = await db.select().from(payments).where(eq(payments.idempotencyKey, data.idempotencyKey)).limit(1);
  if (existingPayment[0]?.status === "completed") {
    const existingBooking = await db.select().from(bookings).where(eq(bookings.paymentId, existingPayment[0].id)).limit(1);
    if (existingBooking[0]?.managementToken) {
      return { success: true, bookingId: existingBooking[0].id, managementToken: existingBooking[0].managementToken };
    }
  }
  if (existingPayment[0] && existingPayment[0].status !== "failed") {
    return { success: false, error: "This booking is already being processed." };
  }

  const humanVerified = await verifyTurnstile(data.turnstileToken ?? "", ip);
  const declineLimit = humanVerified ? LIMITS.declinesPerHour : LIMITS.declinesPerHourNoCaptcha;
  const blocked = await checkoutBlockReason({
    email: data.email, phone: data.phone, ip, sessionIds: [data.sessionId], humanVerified,
  });
  if (blocked) return { success: false, error: blocked };

  const session = await getSessionById(data.sessionId);
  if (!session) return { success: false, error: "This class no longer exists." };
  if (!isBookingWindowOpen(session)) return { success: false, error: "Booking for this class has closed. Please choose another date." };
  if (isSoldOut(session)) return { success: false, error: "Sorry, this class just sold out." };

  const claimed = await claimSeat(data.sessionId);
  if (!claimed) return { success: false, error: "Sorry, this class just sold out." };

  const amountCents = session.price * 100;

  // Everything from here up to the Square charge itself must release the seat on any failure —
  // otherwise a DB hiccup (or any other exception) leaves the seat claimed forever with no
  // booking and no charge to show for it. Once Square confirms the charge went through, we no
  // longer release on error: the customer's card was charged, so the seat must stay theirs even
  // if a later step (e.g. writing the booking row) fails — that failure needs a human to
  // reconcile (see alertAdminError in the outer wrapper), not an auto-release that could let the
  // seat get double-sold out from under a paying customer.
  let paymentRow: typeof payments.$inferSelect;
  try {
    // A previous attempt with this idempotency key may have failed (e.g. card declined) — reuse
    // that row instead of inserting a new one, which would violate the unique key constraint.
    [paymentRow] = existingPayment[0]
      ? await db.update(payments)
          .set({ status: "pending", amountCents, squarePaymentId: null, squareOrderId: null, updatedAt: new Date() })
          .where(eq(payments.id, existingPayment[0].id))
          .returning()
      : await db.insert(payments).values({
          idempotencyKey: data.idempotencyKey,
          amountCents,
          status: "pending",
          buyerEmail: normEmail(data.email),
          buyerPhone: normPhone(data.phone),
          clientIp: ip,
        }).returning();
  } catch (err) {
    await releaseSeat(data.sessionId);
    throw err;
  }

  const paymentResult = await createSquarePayment({
    sourceId: data.sourceId,
    idempotencyKey: data.idempotencyKey,
    amountCents,
    buyerEmail: data.email,
    note: `${CLASS_LABELS[session.classType] ?? session.classType} — ${session.date}`,
  });

  if (!paymentResult.ok) {
    await releaseSeat(data.sessionId);
    await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(eq(payments.id, paymentRow.id));
    await afterDecline({ email: data.email, phone: data.phone, ip }, declineLimit);
    return { success: false, error: paymentResult.error || "Payment failed. Please check your card details and try again." };
  }

  await db.update(payments).set({
    status: "completed",
    squarePaymentId: paymentResult.paymentId,
    squareOrderId: paymentResult.orderId,
    cardFingerprint: paymentResult.cardFingerprint ?? null,
    updatedAt: new Date(),
  }).where(eq(payments.id, paymentRow.id));

  const managementToken = generateManagementToken();

  const [booking] = await db.insert(bookings).values({
    name: `${data.firstName} ${data.lastName}`,
    firstName: data.firstName,
    lastName: data.lastName,
    email: data.email,
    phone: data.phone,
    notes: data.notes || null,
    source: cleanSource(data.source),
    heardFrom: data.heardFrom?.trim().slice(0, 100) || null,
    classType: session.classType,
    bookingType: "dropin",
    date: session.date,
    price: session.price,
    status: "paid",
    sessionId: session.id,
    paymentId: paymentRow.id,
    amountPaidCents: amountCents,
    managementToken,
  }).returning();

  revalidateTag("bookings");
  revalidateTag("class-sessions");

  sendBookingConfirmationEmail({
    firstName: data.firstName,
    email: data.email,
    classType: session.classType,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    amountCents,
    bookingId: booking.id,
    managementToken,
    address: classAddress(session.classType, await getClassSettings().catch(() => undefined)),
  }).catch(() => {});

  sendAdminBookingNotificationEmail({
    firstName: data.firstName,
    lastName: data.lastName,
    classType: session.classType,
    date: session.date,
    startTime: session.startTime,
    amountCents,
  }).catch(() => {});

  sendTelegramBookingNotification({
    name: `${data.firstName} ${data.lastName}`,
    phone: data.phone,
    classType: session.classType,
    date: session.date,
    startTime: session.startTime,
    amountCents,
  }).catch(() => {});

  await sendMetaPurchase({
    bookingId: booking.id,
    valueDollars: amountCents / 100,
    classType: session.classType,
    email: data.email,
    phone: data.phone,
    firstName: data.firstName,
    lastName: data.lastName,
  });

  return { success: true, bookingId: booking.id, managementToken };
}

const MonthlyCheckoutSchema = z.object({
  classType: z.enum(["twerk", "highheels"]),
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  email: z.string().trim().email("Enter a valid email").max(120),
  phone: z.string().trim().regex(/^[\d\s\-+()]{10,}$/, "Enter a valid phone number"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  source: z.string().max(300).optional(),
  heardFrom: z.string().trim().min(1, "Please tell us how you heard about us").max(200),
  sourceId: z.string().min(1),
  idempotencyKey: z.string().uuid(),
  turnstileToken: z.string().max(4096).optional(),
  promoCode: z.string().max(40).optional(),
});

export type MonthlyCheckoutInput = z.infer<typeof MonthlyCheckoutSchema>;

/**
 * Buys a Monthly Pass: one Square charge for the flat monthly price, claiming the next
 * MONTHLY_PASS_SESSION_COUNT bookable sessions of the chosen class up front (same
 * nextBookableSessions rule the client used to preview the dates, so what was shown is what
 * gets booked — re-run server-side since the client's snapshot could be a few minutes stale).
 * The resulting bookings share one `bookingGroupId` and one `paymentId`; refundBookingPayment
 * treats that shared paymentId as the unit of refund, so cancelling any one of them refunds and
 * releases the whole pass rather than just a single date.
 */
/** Same crash-visibility wrapper as createPaidBooking, above. */
export async function createPaidMonthlyBooking(input: MonthlyCheckoutInput): Promise<CheckoutResult> {
  try {
    return await createPaidMonthlyBookingImpl(input);
  } catch (error) {
    await alertAdminError("createPaidMonthlyBooking", error);
    return { success: false, error: "Something went wrong. Please try again or contact us directly." };
  }
}

async function createPaidMonthlyBookingImpl(input: MonthlyCheckoutInput): Promise<CheckoutResult> {
  const hdrs = await headers();
  const ip = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await rateLimit(`checkout:${ip}`, 8, 10 * 60 * 1000))) {
    return { success: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }

  const parsed = MonthlyCheckoutSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid booking details" };
  }
  const data = parsed.data;
  const classType = data.classType as ClassId;
  const classInfo = CLASS_STATIC[classType];
  const classSettings = await getClassSettings();
  const monthlyPrice = classSettings[classType]?.monthlyPrice ?? classInfo.monthly;
  if (!monthlyPrice) return { success: false, error: "Monthly Pass isn't available for this class." };

  // Promo code (one use per person, by email or phone). Checked before any seat is claimed.
  const promo = data.promoCode?.trim() ? findPromo(data.promoCode) : null;
  if (data.promoCode?.trim() && !promo) return { success: false, error: PROMO_MSG.invalid };
  if (promo && await promoAlreadyUsed(promo.code, { email: data.email, phone: data.phone })) {
    return { success: false, error: PROMO_MSG.used };
  }

  const existingPayment = await db.select().from(payments).where(eq(payments.idempotencyKey, data.idempotencyKey)).limit(1);
  if (existingPayment[0]?.status === "completed") {
    const existingBooking = await db.select().from(bookings).where(eq(bookings.paymentId, existingPayment[0].id)).limit(1);
    if (existingBooking[0]?.managementToken) {
      return { success: true, bookingId: existingBooking[0].id, managementToken: existingBooking[0].managementToken };
    }
  }
  if (existingPayment[0] && existingPayment[0].status !== "failed") {
    return { success: false, error: "This booking is already being processed." };
  }

  const allUpcoming = await getUpcomingSessions();
  const picks = nextBookableSessions(allUpcoming.filter((s) => s.classType === classType), MONTHLY_PASS_SESSION_COUNT);
  if (picks.length < MONTHLY_PASS_SESSION_COUNT) {
    return { success: false, error: "Not enough upcoming classes are open right now for a Monthly Pass. Please contact us." };
  }

  const humanVerified = await verifyTurnstile(data.turnstileToken ?? "", ip);
  const declineLimit = humanVerified ? LIMITS.declinesPerHour : LIMITS.declinesPerHourNoCaptcha;
  const blocked = await checkoutBlockReason({
    email: data.email, phone: data.phone, ip, sessionIds: picks.map((s) => s.id), humanVerified,
  });
  if (blocked) return { success: false, error: blocked };

  // Same release-on-any-failure guarantee as createPaidBookingImpl, above, applied to every
  // seat claimed for the pass: anything that throws before Square confirms the charge must give
  // all of them back, not just the ones covered by an explicit failure branch.
  const amountCents = priceAfterPromo(monthlyPrice, promo) * 100;
  const claimedIds: number[] = [];
  let paymentRow: typeof payments.$inferSelect;
  try {
    for (const s of picks) {
      const ok = await claimSeat(s.id);
      if (!ok) {
        for (const id of claimedIds) await releaseSeat(id);
        return { success: false, error: "Sorry, one of these classes just sold out. Please try again." };
      }
      claimedIds.push(s.id);
    }

    [paymentRow] = existingPayment[0]
      ? await db.update(payments)
          .set({ status: "pending", amountCents, promoCode: promo?.code ?? null, squarePaymentId: null, squareOrderId: null, updatedAt: new Date() })
          .where(eq(payments.id, existingPayment[0].id))
          .returning()
      : await db.insert(payments).values({
          idempotencyKey: data.idempotencyKey,
          amountCents,
          status: "pending",
          buyerEmail: normEmail(data.email),
          buyerPhone: normPhone(data.phone),
          clientIp: ip,
          promoCode: promo?.code ?? null,
        }).returning();
  } catch (err) {
    for (const id of claimedIds) await releaseSeat(id);
    throw err;
  }

  const paymentResult = await createSquarePayment({
    sourceId: data.sourceId,
    idempotencyKey: data.idempotencyKey,
    amountCents,
    buyerEmail: data.email,
    note: `${CLASS_LABELS[classType] ?? classType} — Monthly Pass (${picks.length} classes)${promo ? ` · promo ${promo.code}` : ""}`,
  });

  if (!paymentResult.ok) {
    for (const id of claimedIds) await releaseSeat(id);
    await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(eq(payments.id, paymentRow.id));
    await afterDecline({ email: data.email, phone: data.phone, ip }, declineLimit);
    return { success: false, error: paymentResult.error || "Payment failed. Please check your card details and try again." };
  }

  await db.update(payments).set({
    status: "completed",
    squarePaymentId: paymentResult.paymentId,
    squareOrderId: paymentResult.orderId,
    cardFingerprint: paymentResult.cardFingerprint ?? null,
    updatedAt: new Date(),
  }).where(eq(payments.id, paymentRow.id));

  const bookingGroupId = crypto.randomUUID();
  const perSessionCents = Math.round(amountCents / picks.length);

  const inserted = await db.insert(bookings).values(
    picks.map((s) => ({
      name: `${data.firstName} ${data.lastName}`,
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      phone: data.phone,
      notes: data.notes || null,
      source: cleanSource(data.source),
      heardFrom: data.heardFrom?.trim().slice(0, 100) || null,
      classType: s.classType,
      bookingType: "monthly",
      date: s.date,
      price: Math.round(perSessionCents / 100),
      status: "paid",
      sessionId: s.id,
      paymentId: paymentRow.id,
      amountPaidCents: perSessionCents,
      bookingGroupId,
      managementToken: generateManagementToken(),
    }))
  ).returning();

  revalidateTag("bookings");
  revalidateTag("class-sessions");

  const primary = inserted[0];

  sendMonthlyPassConfirmationEmail({
    firstName: data.firstName,
    email: data.email,
    classType,
    sessions: picks,
    amountCents,
    bookingId: primary.id,
    managementToken: primary.managementToken!,
    address: classAddress(classType, classSettings),
  }).catch(() => {});

  sendAdminMonthlyPassNotificationEmail({
    firstName: data.firstName,
    lastName: data.lastName,
    classType,
    sessions: picks,
    amountCents,
    promoCode: promo?.code,
  }).catch(() => {});

  sendTelegramMonthlyPassNotification({
    name: `${data.firstName} ${data.lastName}`,
    phone: data.phone,
    classType,
    sessions: picks,
    amountCents,
    promoCode: promo?.code,
  }).catch(() => {});

  await sendMetaPurchase({
    bookingId: primary.id,
    valueDollars: amountCents / 100,
    classType,
    email: data.email,
    phone: data.phone,
    firstName: data.firstName,
    lastName: data.lastName,
  });

  return { success: true, bookingId: primary.id, managementToken: primary.managementToken! };
}

async function sendTelegramMonthlyPassNotification(data: {
  name: string; phone: string; classType: string; sessions: { date: string; startTime: string }[]; amountCents: number; promoCode?: string;
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const dateList = data.sessions
    .map((s) => new Date(s.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) + ` · ${s.startTime}`)
    .join("\n     ");

  const lines = [
    `✅ <b>New PAID Monthly Pass — ${classLabel}</b>`,
    `<blockquote>`,
    `👤  <b>Name</b>\n     ${data.name}`,
    ``,
    `📱  <b>Phone</b>\n     ${data.phone}`,
    ``,
    `🗓  <b>${data.sessions.length} Classes</b>\n     ${dateList}`,
    ``,
    `💵  <b>Paid</b>\n     $${(data.amountCents / 100).toFixed(2)}${data.promoCode ? ` (promo ${data.promoCode})` : ""}`,
    `</blockquote>`,
  ].join("\n");

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: lines, parse_mode: "HTML" }),
  }).catch(() => {});
}

async function sendTelegramBookingNotification(data: {
  name: string; phone: string; classType: string; date: string; startTime: string; amountCents: number;
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const dateFormatted = new Date(data.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;

  const lines = [
    `✅ <b>New PAID Booking — ${classLabel}</b>`,
    `<blockquote>`,
    `👤  <b>Name</b>\n     ${data.name}`,
    ``,
    `📱  <b>Phone</b>\n     ${data.phone}`,
    ``,
    `🗓  <b>Date</b>\n     ${dateFormatted} · ${data.startTime}`,
    ``,
    `💵  <b>Paid</b>\n     $${(data.amountCents / 100).toFixed(2)}`,
    `</blockquote>`,
  ].join("\n");

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: lines, parse_mode: "HTML" }),
  }).catch(() => {});
}
