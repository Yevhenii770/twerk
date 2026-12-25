"use server";

import { db } from "@/db";
import { bookings, classScheduleInterest, classSessions, payments } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { headers } from "next/headers";
import { revalidateTag } from "next/cache";
import crypto from "crypto";
import { claimSeat, releaseSeat } from "@/lib/reserve";
import { createSquarePayment } from "@/lib/square";
import { generateManagementToken } from "@/lib/token";
import { rateLimit } from "@/lib/rateLimit";
import { getClassSettings, getCurrentUser } from "@/lib/dal";
import { getSessionById } from "@/lib/sessions";
import { classAddress, STUDIO_PHONE } from "@/lib/studio";
import { alertAdminError } from "@/lib/alerts";
import { sendMetaPurchase } from "@/lib/metaCapi";
import { checkoutBlockReason, afterDecline, normEmail, normPhone } from "@/lib/abuse";
import { verifyTurnstile } from "@/lib/turnstile";
import { studioTodayIso, classStartUtc, isBookingWindowOpen } from "@/lib/studioTime";
import { CLASS_IDS, CLASS_STATIC, type ClassId } from "@/lib/classes";
import {
  CHALLENGE, CHALLENGE_CANCEL_HOURS, CHALLENGE_REFUND_MINUTES, canBookChallengeClass, canCancelChallengeClass,
  challengeBalance, challengePhase, fmtShort, spotsLeft,
} from "@/lib/challenge";
import { challengeTakenNow } from "@/lib/challengeData";
import { sendAdminChallengeNotificationEmail, sendChallengeConfirmationEmail, sendChallengeTransferEmail, sendChallengeWaitlistEmail } from "@/lib/email";

const Person = {
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  email: z.string().trim().email("Enter a valid email").max(120),
  phone: z.string().trim().regex(/^[\d\s\-+()]{10,}$/, "Enter a valid phone number"),
};

const ChallengeCheckoutSchema = z.object({
  ...Person,
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  source: z.string().max(200).optional(),
  heardFrom: z.string().max(200).optional(),
  sourceId: z.string().min(1),
  idempotencyKey: z.string().uuid(),
  turnstileToken: z.string().max(4096).optional(),
});

export type ChallengeCheckoutInput = z.infer<typeof ChallengeCheckoutSchema>;
type Result = { success: true; bookingId: number; managementToken: string } | { success: false; error: string };

function cleanSource(s?: string): string | null {
  const v = (s ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 80);
  return v || null;
}

async function clientIp() {
  const hdrs = await headers();
  return hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

async function addressesNow() {
  const settings = await getClassSettings();
  return Object.fromEntries(CLASS_IDS.map((id) => [id, classAddress(id, settings)])) as Record<ClassId, string>;
}

/** Same crash-visibility wrapper as the other checkouts. */
export async function createPaidChallengeBooking(input: ChallengeCheckoutInput): Promise<Result> {
  try {
    return await createPaidChallengeImpl(input);
  } catch (error) {
    await alertAdminError("createPaidChallengeBooking", error);
    return { success: false, error: "Something went wrong. Please try again or contact us directly." };
  }
}

/**
 * Buys a 12-Class Challenge pass: one Square charge, one 'challenge_pass' row (balance of 12,
 * private link). No dates yet: the student books the classes they want on their challenge page.
 * Enforced here, not only in the UI: the sign-up window and the 10-pass cap.
 */
async function createPaidChallengeImpl(input: ChallengeCheckoutInput): Promise<Result> {
  const ip = await clientIp();
  if (!(await rateLimit(`checkout:${ip}`, 8, 10 * 60 * 1000))) {
    return { success: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }
  const parsed = ChallengeCheckoutSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Invalid details" };
  const data = parsed.data;
  const today = studioTodayIso();

  if (challengePhase(today) !== "open") {
    return { success: false, error: today < CHALLENGE.salesOpen ? `Sign-ups open ${fmtShort(CHALLENGE.salesOpen)}.` : "Sign-ups for the challenge are closed." };
  }

  const existingPayment = await db.select().from(payments).where(eq(payments.idempotencyKey, data.idempotencyKey)).limit(1);
  if (existingPayment[0]?.status === "completed") {
    const existing = await db.select().from(bookings).where(eq(bookings.paymentId, existingPayment[0].id)).limit(1);
    if (existing[0]?.managementToken) return { success: true, bookingId: existing[0].id, managementToken: existing[0].managementToken };
  }
  if (existingPayment[0] && existingPayment[0].status !== "failed") {
    return { success: false, error: "This booking is already being processed." };
  }

  if (spotsLeft(await challengeTakenNow()) <= 0) {
    return { success: false, error: "Sorry, all challenge passes just sold out." };
  }

  const humanVerified = await verifyTurnstile(data.turnstileToken ?? "", ip);
  const blocked = await checkoutBlockReason({ email: data.email, phone: data.phone, ip, sessionIds: [], humanVerified });
  if (blocked) return { success: false, error: blocked };

  const amountCents = CHALLENGE.price * 100;
  const [paymentRow] = existingPayment[0]
    ? await db.update(payments)
        .set({ status: "pending", amountCents, squarePaymentId: null, squareOrderId: null, updatedAt: new Date() })
        .where(eq(payments.id, existingPayment[0].id)).returning()
    : await db.insert(payments).values({
        idempotencyKey: data.idempotencyKey, amountCents, status: "pending",
        buyerEmail: normEmail(data.email), buyerPhone: normPhone(data.phone), clientIp: ip,
      }).returning();

  const paymentResult = await createSquarePayment({
    sourceId: data.sourceId, idempotencyKey: data.idempotencyKey, amountCents, buyerEmail: data.email,
    note: `12-Class Challenge (12 classes)`,
  });
  if (!paymentResult.ok) {
    await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(eq(payments.id, paymentRow.id));
    await afterDecline({ email: data.email, phone: data.phone, ip });
    return { success: false, error: paymentResult.error || "Payment failed. Please check your card details and try again." };
  }

  await db.update(payments).set({
    status: "completed", squarePaymentId: paymentResult.paymentId, squareOrderId: paymentResult.orderId,
    cardFingerprint: paymentResult.cardFingerprint ?? null, updatedAt: new Date(),
  }).where(eq(payments.id, paymentRow.id));

  const [pass] = await db.insert(bookings).values({
    name: `${data.firstName} ${data.lastName}`, firstName: data.firstName, lastName: data.lastName,
    email: data.email, phone: data.phone, notes: data.notes || null,
    source: cleanSource(data.source), heardFrom: data.heardFrom?.trim().slice(0, 100) || null,
    classType: "challenge", bookingType: "challenge_pass", date: today, price: CHALLENGE.price,
    status: "paid", paymentId: paymentRow.id, amountPaidCents: amountCents,
    bookingGroupId: crypto.randomUUID(), managementToken: generateManagementToken(),
    followupSentAt: new Date(), // the first-class "thank you" email is not for challenge students
  }).returning();
  revalidateTag("bookings");

  const left = spotsLeft(await challengeTakenNow());
  const refundUntilLabel = new Date(pass.createdAt.getTime() + CHALLENGE_REFUND_MINUTES * 60_000)
    .toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
  sendChallengeConfirmationEmail({
    firstName: data.firstName, email: data.email, amountCents, bookingId: pass.id, managementToken: pass.managementToken!, refundUntilLabel,
  }).catch(() => {});
  sendAdminChallengeNotificationEmail({
    firstName: data.firstName, lastName: data.lastName, phone: data.phone, amountCents, passesLeftText: `Challenge passes left: ${left} of ${CHALLENGE.totalPasses}`,
  }).catch(() => {});
  sendTelegram([`✅ <b>New 12-Class Challenge</b>`, `👤 ${data.firstName} ${data.lastName} · ${data.phone}`, `💵 $${CHALLENGE.price} · passes left ${left}/${CHALLENGE.totalPasses}`].join("\n")).catch(() => {});
  await sendMetaPurchase({
    bookingId: pass.id, valueDollars: CHALLENGE.price, classType: "challenge",
    email: data.email, phone: data.phone, firstName: data.firstName, lastName: data.lastName,
  });

  return { success: true, bookingId: pass.id, managementToken: pass.managementToken! };
}

// ─── The student's own bookings (token = private link from their emails) ───────────────────

/** The pass behind any token of the group (the pass row itself or one of its class bookings). */
async function passForToken(token: string) {
  if (!token) return null;
  const [b] = await db.select().from(bookings).where(eq(bookings.managementToken, token)).limit(1);
  if (!b?.bookingGroupId) return null;
  const [pass] = await db.select().from(bookings)
    .where(and(eq(bookings.bookingGroupId, b.bookingGroupId), eq(bookings.bookingType, "challenge_pass"))).limit(1);
  if (!pass || pass.status !== "paid") return null;
  return pass;
}

async function classesOfPayment(paymentId: number) {
  return db.select({ b: bookings, s: classSessions }).from(bookings)
    .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
    .where(and(eq(bookings.paymentId, paymentId), eq(bookings.bookingType, "challenge")));
}

/** Book one class with the pass: any open Twerk or High Heels session, within 15 weeks. */
export async function bookChallengeClass(token: string, sessionId: number): Promise<{ success: true } | { success: false; error: string }> {
  const ip = await clientIp();
  if (!(await rateLimit(`challenge-book:${ip}`, 40, 10 * 60 * 1000))) return { success: false, error: "Too many attempts. Please wait a few minutes." };
  const pass = await passForToken(token);
  if (!pass || !pass.paymentId) return { success: false, error: "Challenge not found." };
  if (pass.status !== "paid") return { success: false, error: "This challenge is no longer active." };

  const session = await getSessionById(sessionId);
  if (!session || session.cancelled || !session.bookingOpen || !isBookingWindowOpen(session, Date.now())) {
    return { success: false, error: "This class can’t be booked anymore." };
  }
  if (session.date < CHALLENGE.starts) return { success: false, error: "Challenge classes start " + fmtShort(CHALLENGE.starts) + "." };
  if (session.booked >= session.capacity) return { success: false, error: "Sorry, this class is full." };

  const mine = await classesOfPayment(pass.paymentId);
  const balance = challengeBalance(mine.map(r => ({ id: r.b.id, date: r.s.date, startTime: r.s.startTime, status: r.b.status, attended: r.b.attended })), studioTodayIso());
  const check = canBookChallengeClass({ balance, sessionDate: session.date, alreadyBooked: mine.some(r => r.b.status === "paid" && r.s.id === session.id) });
  if (!check.ok) return { success: false, error: check.error };

  if (!(await claimSeat(session.id))) return { success: false, error: "Sorry, this class just filled up." };
  try {
    await db.insert(bookings).values({
      name: pass.name, firstName: pass.firstName, lastName: pass.lastName, email: pass.email, phone: pass.phone,
      classType: session.classType, bookingType: "challenge", date: session.date, price: CHALLENGE.price / CHALLENGE.classes,
      status: "paid", sessionId: session.id, paymentId: pass.paymentId, amountPaidCents: null,
      bookingGroupId: pass.bookingGroupId, managementToken: generateManagementToken(), followupSentAt: new Date(),
    });
  } catch (err) {
    await releaseSeat(session.id);
    throw err;
  }
  // Two taps at once could both pass the balance check: re-count and undo the extra one.
  const after = (await classesOfPayment(pass.paymentId)).filter(r => r.b.status === "paid");
  if (after.length > CHALLENGE.classes || after.filter(r => r.s.id === session.id).length > 1) {
    const mineNow = after.filter(r => r.s.id === session.id).sort((a, b) => b.b.id - a.b.id)[0];
    await db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, mineNow.b.id));
    await releaseSeat(session.id);
    revalidateTag("bookings");
    return { success: false, error: "All 12 classes are booked. Cancel one to pick another date." };
  }
  revalidateTag("bookings");
  revalidateTag("class-sessions");
  return { success: true };
}

/** Cancel a booked class: the seat is freed and the class goes back to the balance (until 2h before). */
export async function cancelChallengeClass(token: string, bookingId: number): Promise<{ success: true } | { success: false; error: string }> {
  const ip = await clientIp();
  if (!(await rateLimit(`challenge-cancel:${ip}`, 30, 10 * 60 * 1000))) return { success: false, error: "Too many attempts. Please wait a few minutes." };
  const pass = await passForToken(token);
  if (!pass) return { success: false, error: "Challenge not found." };
  const [row] = await db.select({ b: bookings, s: classSessions }).from(bookings)
    .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
    .where(and(eq(bookings.id, bookingId), eq(bookings.bookingGroupId, pass.bookingGroupId!), eq(bookings.bookingType, "challenge"))).limit(1);
  if (!row || row.b.status !== "paid") return { success: false, error: "Class not found." };
  if (!canCancelChallengeClass(classStartUtc(row.s.date, row.s.startTime))) {
    return { success: false, error: `Classes can be cancelled up to ${CHALLENGE_CANCEL_HOURS} hours before they start. Text us at ${STUDIO_PHONE} if something came up.` };
  }
  await db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, row.b.id));
  await releaseSeat(row.s.id);
  revalidateTag("bookings");
  revalidateTag("class-sessions");
  return { success: true };
}

/** "Remind me when sign-ups open" (before Jan 5). Stored with the other interest leads, class_type 'challenge'. */
export async function joinChallengeWaitlist(_: unknown, formData: FormData): Promise<{ success: boolean; error?: string }> {
  if (formData.get("website")) return { success: true }; // honeypot
  const ip = await clientIp();
  if (!(await rateLimit(`challenge-waitlist:${ip}`, 5, 10 * 60 * 1000))) {
    return { success: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }
  const parsed = z.object({
    name: z.string().trim().max(80).optional().or(z.literal("")),
    email: z.string().trim().email("Enter a valid email").max(120),
  }).safeParse({ name: formData.get("name") || "", email: formData.get("email") || "" });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Enter a valid email" };

  const email = parsed.data.email.toLowerCase();
  const existing = await db.select({ id: classScheduleInterest.id }).from(classScheduleInterest)
    .where(and(eq(classScheduleInterest.classType, "challenge"), eq(classScheduleInterest.email, email))).limit(1);
  if (!existing.length) {
    await db.insert(classScheduleInterest).values({ classType: "challenge", name: parsed.data.name || null, email });
    sendTelegram(`🔔 <b>Challenge waitlist</b>\n${parsed.data.name || ""} ${email}`).catch(() => {});
    await sendChallengeWaitlistEmail({
      name: parsed.data.name || null, email, price: CHALLENGE.price, classes: CHALLENGE.classes,
      totalPasses: CHALLENGE.totalPasses, salesOpen: CHALLENGE.salesOpen, starts: CHALLENGE.starts,
    });
  }
  return { success: true };
}

// ─── Pass to a friend ──────────────────────────────────────────────────────────────────────

const TransferSchema = z.object(Person);
export type TransferInput = z.infer<typeof TransferSchema>;

/**
 * Gives the rest of a challenge to a friend: the pass (remaining balance) and every booked class
 * from today on move to the friend's name, with a new private link; the friend gets an email.
 * Classes already done stay with the original buyer as history. Seats and payment are untouched.
 */
async function transferChallenge(passId: number, friend: TransferInput): Promise<{ success: true; left: number } | { success: false; error: string }> {
  const parsed = TransferSchema.safeParse(friend);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Check your friend's details" };
  const f = parsed.data;

  const [pass] = await db.select().from(bookings).where(eq(bookings.id, passId)).limit(1);
  if (!pass || pass.bookingType !== "challenge_pass" || pass.status !== "paid" || !pass.paymentId || !pass.bookingGroupId) {
    return { success: false, error: "This isn't an active challenge." };
  }
  if (normEmail(f.email) === normEmail(pass.email ?? "")) return { success: false, error: "That's your own email. Please enter your friend's details." };

  const today = studioTodayIso();
  const mine = await classesOfPayment(pass.paymentId);
  const balance = challengeBalance(mine.map(r => ({ id: r.b.id, date: r.s.date, startTime: r.s.startTime, status: r.b.status, attended: r.b.attended })), today);
  const future = mine.filter(r => r.b.status === "paid" && r.b.bookingGroupId === pass.bookingGroupId && r.s.date >= today && r.b.attended !== true);
  const giving = balance.left + future.length;
  if (giving <= 0) return { success: false, error: "There are no classes left to pass on." };

  const newGroup = crypto.randomUUID();
  const stamp = today;
  const who = { name: `${f.firstName} ${f.lastName}`, firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone };
  const passToken = generateManagementToken();
  await db.update(bookings).set({ ...who, bookingGroupId: newGroup, managementToken: passToken, adminNotes: `Challenge passed on by ${pass.name} on ${stamp}` })
    .where(eq(bookings.id, pass.id));
  for (const r of future) {
    await db.update(bookings).set({ ...who, bookingGroupId: newGroup, managementToken: generateManagementToken(), reminderSentAt: null })
      .where(eq(bookings.id, r.b.id));
  }
  // The original buyer keeps their done classes; mark them so their page explains where the rest went.
  const kept = mine.filter(r => r.b.bookingGroupId === pass.bookingGroupId && !future.some(x => x.b.id === r.b.id)).map(r => r.b.id);
  if (kept.length) await db.update(bookings).set({ adminNotes: `Passed the rest of the challenge to ${f.firstName} ${f.lastName} on ${stamp}` }).where(inArray(bookings.id, kept));
  revalidateTag("bookings");

  await sendChallengeTransferEmail({
    firstName: f.firstName, email: f.email, fromName: pass.firstName || pass.name.split(" ")[0], managementToken: passToken,
    classesGiven: giving, booked: future.map(r => r.s), addresses: await addressesNow(),
  });
  sendTelegram(`🔁 <b>Challenge passed on</b>\n${pass.name} → ${f.firstName} ${f.lastName} (${f.phone})\n${giving} classes`).catch(() => {});
  return { success: true, left: giving };
}

/** Customer side: from their private challenge page. */
export async function transferOwnChallenge(token: string, friend: TransferInput) {
  const ip = await clientIp();
  if (!(await rateLimit(`challenge-transfer:${ip}`, 5, 60 * 60 * 1000))) {
    return { success: false as const, error: "Too many attempts. Please try again later." };
  }
  const pass = await passForToken(token);
  if (!pass) return { success: false as const, error: "Challenge not found" };
  return transferChallenge(pass.id, friend);
}

/** Admin side: same transfer from the admin Challenge panel. */
export async function adminTransferChallenge(passId: number, friend: TransferInput) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return { success: false as const, error: "Not authorized" };
  return transferChallenge(passId, friend);
}

/** Admin panel data: every pass with its balance and next class, plus the "remind me" list. */
export async function getChallengeAdminData() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  const passes = await db.select().from(bookings).where(eq(bookings.bookingType, "challenge_pass"));
  const paymentIds = passes.map(p => p.paymentId).filter((x): x is number => x != null);
  const classes = paymentIds.length
    ? await db.select({ b: bookings, s: classSessions }).from(bookings)
        .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
        .where(and(inArray(bookings.paymentId, paymentIds), eq(bookings.bookingType, "challenge")))
    : [];
  const today = studioTodayIso();
  const rows = passes.map(p => {
    const mine = classes.filter(c => c.b.paymentId === p.paymentId);
    const bal = challengeBalance(mine.map(r => ({ id: r.b.id, date: r.s.date, startTime: r.s.startTime, status: r.b.status, attended: r.b.attended })), today);
    const next = bal.upcoming[0];
    return {
      passId: p.id, name: p.name, email: p.email, phone: p.phone, status: p.status, note: p.adminNotes, createdAt: p.createdAt,
      done: bal.done, booked: bal.upcoming.length, left: bal.left, total: bal.total,
      next: next ? `${fmtShort(next.date, true)} · ${CLASS_STATIC[(mine.find(m => m.b.id === next.id)?.s.classType ?? "twerk") as ClassId]?.label ?? ""}` : null,
      validUntil: bal.validUntil,
    };
  }).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const waitlist = await db.select().from(classScheduleInterest).where(eq(classScheduleInterest.classType, "challenge"));
  return { passes: rows, waitlist, left: spotsLeft(await challengeTakenNow()) };
}

async function sendTelegram(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
  }).catch(() => {});
}

