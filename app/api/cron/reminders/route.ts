import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { bookings, classSessions } from "@/db/schema";
import { getClassSettings } from "@/lib/dal";
import { classAddress } from "@/lib/studio";
import { sendReminderEmail, sendChallengeReminderEmail } from "@/lib/email";
import { CHALLENGE, challengeProgress } from "@/lib/challenge";
import { studioTodayIso } from "@/lib/studioTime";
import { runFirstClassFollowups } from "@/lib/followup";
import { runChallengeCampaign } from "@/lib/challengeCampaign";
import { alertAdminError } from "@/lib/alerts";
import { ensureUpcomingSessions } from "@/lib/sessions";
import { revalidateTag } from "next/cache";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // challenge campaign days send a few dozen emails, 2 per second

/** Tomorrow's date in Portland, "YYYY-MM-DD". */
function tomorrowInPortland(now = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
  return fmt.format(new Date(now.getTime() + 24 * 60 * 60 * 1000));
}

/**
 * Daily cron (vercel.json): emails everyone with a paid booking for tomorrow — with the hall
 * address for THEIR class, read now, so an admin address change reaches people already booked.
 * Idempotent: each booking is claimed via reminder_sent_at before sending, so a re-run or a
 * stray request never sends twice.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret
    ? req.headers.get("authorization") === `Bearer ${secret}`
    : (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!authorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Keep the 8-week session calendar filled daily (the /book page now does this only every few hours).
  try { await ensureUpcomingSessions(); revalidateTag("class-sessions"); } catch (e) { console.error("ensureUpcomingSessions in cron failed:", e); }

  const date = tomorrowInPortland();
  const rows = await db
    .select({ booking: bookings, session: classSessions })
    .from(bookings)
    .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
    .where(and(
      eq(classSessions.date, date),
      eq(classSessions.cancelled, false),
      eq(bookings.status, "paid"),
      isNotNull(bookings.email),
      isNull(bookings.reminderSentAt),
    ));

  const settings = await getClassSettings();
  // Challenge classes get a progress reminder ("class 6 of 12"): load each challenge's whole group once.
  const groupIds = [...new Set(rows.filter(r => r.booking.bookingType === "challenge" && r.booking.bookingGroupId).map(r => r.booking.bookingGroupId!))];
  const groupRows = groupIds.length
    ? await db.select({ booking: bookings, session: classSessions }).from(bookings)
        .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
        .where(inArray(bookings.bookingGroupId, groupIds))
    : [];
  const today = studioTodayIso();
  let sent = 0;
  for (const { booking, session } of rows) {
    const [claimed] = await db
      .update(bookings)
      .set({ reminderSentAt: new Date() })
      .where(and(eq(bookings.id, booking.id), isNull(bookings.reminderSentAt)))
      .returning();
    if (!claimed) continue;

    const group = booking.bookingType === "challenge"
      ? groupRows.filter(g => g.booking.bookingGroupId === booking.bookingGroupId && g.booking.bookingType === "challenge" && g.booking.status === "paid")
          .sort((a, b) => a.session.date.localeCompare(b.session.date) || a.session.startTime.localeCompare(b.session.startTime))
      : [];
    const ok = group.length ? await (async () => {
      // Progress out of the 12 on the pass (not out of how many are booked so far).
      const p = challengeProgress(group.map(g => ({ date: g.session.date, attended: g.booking.attended })), today, CHALLENGE.classes);
      return sendChallengeReminderEmail({
        firstName: booking.firstName || booking.name.split(" ")[0],
        email: booking.email!,
        classType: session.classType,
        date: session.date,
        startTime: session.startTime,
        endTime: session.endTime,
        managementToken: booking.managementToken ?? "",
        address: classAddress(session.classType, settings),
        classNumber: group.findIndex(g => g.booking.id === booking.id) + 1,
        total: CHALLENGE.classes,
        done: p.done,
        milestone: p.milestone,
      });
    })() : await sendReminderEmail({
      firstName: booking.firstName || booking.name.split(" ")[0],
      email: booking.email!,
      classType: session.classType,
      date: session.date,
      startTime: session.startTime,
      endTime: session.endTime,
      managementToken: booking.managementToken ?? "",
      address: classAddress(session.classType, settings),
    });
    if (ok) sent++;
    else await db.update(bookings).set({ reminderSentAt: null }).where(eq(bookings.id, booking.id));
  }

  // Same daily run: "thanks for your first class" emails to new students (lib/followup.ts).
  let followups: { sent: number; skipped: number } | { error: string };
  try {
    const res = await runFirstClassFollowups();
    followups = { sent: res.filter(r => r.action === "sent").length, skipped: res.filter(r => r.action === "skipped").length };
  } catch (e) {
    await alertAdminError("first-class followups", e);
    followups = { error: "failed" };
  }

  // 12-Class Challenge: "sign-ups are open" on Jan 5, "2 days left" on Jan 20 (lib/challengeCampaign.ts).
  let campaign: Awaited<ReturnType<typeof runChallengeCampaign>> | { error: string };
  try {
    campaign = await runChallengeCampaign(studioTodayIso());
  } catch (e) {
    await alertAdminError("challenge campaign", e);
    campaign = { error: "failed" };
  }

  return NextResponse.json({ date, candidates: rows.length, sent, followups, campaign });
}
