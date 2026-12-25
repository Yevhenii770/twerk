import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { bookings, classScheduleInterest, emailLog, emailUnsubscribes } from "@/db/schema";
import { CHALLENGE, CHALLENGE_REFUND_MINUTES, spotsLeft } from "@/lib/challenge";
import { challengeTakenNow } from "@/lib/challengeData";
import { CHALLENGE_CAMPAIGN_SUBJECT, sendChallengeCampaignEmail, type ChallengeCampaign } from "@/lib/email";
import { unsubscribeUrl } from "@/lib/unsubscribe";
import { classAddress } from "@/lib/studio";

/** Which campaign goes out today (studio date): sign-ups open day, and 2 days before they close. */
export function campaignForDate(todayIso: string): ChallengeCampaign | null {
  if (todayIso === CHALLENGE.salesOpen) return "open";
  const d = new Date(CHALLENGE.salesClose + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 2);
  if (todayIso === d.toISOString().slice(0, 10)) return "last";
  return null;
}

/** Everyone who took a class or asked for a reminder, minus buyers, unsubscribes and people already sent this one. */
export async function campaignRecipients(kind: ChallengeCampaign) {
  const people = new Map<string, string | null>();
  const past = await db.select({ email: bookings.email, firstName: bookings.firstName, name: bookings.name })
    .from(bookings)
    .where(and(isNotNull(bookings.email), inArray(bookings.status, ["paid", "refunded", "cancelled"]), ne(bookings.bookingType, "challenge_pass")))
    .orderBy(bookings.createdAt);
  for (const p of past) if (p.email?.includes("@")) people.set(p.email.trim().toLowerCase(), p.firstName || p.name || null);
  const waitlist = await db.select({ email: classScheduleInterest.email, name: classScheduleInterest.name })
    .from(classScheduleInterest).where(eq(classScheduleInterest.classType, "challenge"));
  for (const w of waitlist) if (w.email?.includes("@")) { const e = w.email.trim().toLowerCase(); if (!people.get(e)) people.set(e, w.name || null); }

  const skip = new Set<string>();
  const buyers = await db.select({ email: bookings.email }).from(bookings)
    .where(and(eq(bookings.bookingType, "challenge_pass"), eq(bookings.status, "paid"), isNotNull(bookings.email)));
  for (const b of buyers) skip.add(b.email!.trim().toLowerCase());
  for (const u of await db.select({ email: emailUnsubscribes.email }).from(emailUnsubscribes)) skip.add(u.email);
  const sent = await db.select({ to: emailLog.to }).from(emailLog)
    .where(and(eq(emailLog.subject, CHALLENGE_CAMPAIGN_SUBJECT[kind]), eq(emailLog.status, "sent")));
  for (const s of sent) skip.add(s.to.trim().toLowerCase());

  return [...people].filter(([e]) => !skip.has(e)).map(([email, name]) => ({ email, name }));
}

/** Called by the daily cron. Idempotent: anyone already sent this campaign (email_log) is skipped. */
export async function runChallengeCampaign(todayIso: string): Promise<{ kind: ChallengeCampaign | null; sent: number; failed: number; skipped?: string }> {
  const kind = campaignForDate(todayIso);
  if (!kind) return { kind, sent: 0, failed: 0 };
  const left = spotsLeft(await challengeTakenNow());
  if (left <= 0) return { kind, sent: 0, failed: 0, skipped: "sold out" };
  const list = await campaignRecipients(kind);
  let sent = 0, failed = 0;
  for (const r of list) {
    const ok = await sendChallengeCampaignEmail({
      kind, name: r.name, email: r.email, price: CHALLENGE.price, classes: CHALLENGE.classes, validWeeks: CHALLENGE.validWeeks,
      starts: CHALLENGE.starts, salesClose: CHALLENGE.salesClose, passesLeft: left, totalPasses: CHALLENGE.totalPasses,
      refundMinutes: CHALLENGE_REFUND_MINUTES, unsubscribeUrl: unsubscribeUrl(r.email), studioAddress: classAddress("highheels"),
    });
    if (ok) sent++; else failed++;
    await new Promise(res => setTimeout(res, 600)); // Resend: max 2 requests per second
  }
  return { kind, sent, failed };
}

