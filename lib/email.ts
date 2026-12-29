import { Resend } from "resend";
import { db } from "@/db";
import { emailLog } from "@/db/schema";
import { buildGoogleCalendarUrl } from "@/lib/calendar";
import { directionsUrl, passSwapNote } from "@/lib/studio";

const FROM = process.env.EMAIL_FROM || "bounce lab <booking@bounce-lab.com>";
const ADMIN_EMAIL = process.env.ADMIN_NOTIFICATION_EMAIL;

function client(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  const resend = new Resend(key);
  // Every send is written to email_log (admin → Emails). Logging never blocks or breaks a send.
  const send = resend.emails.send.bind(resend.emails);
  resend.emails.send = (async (payload, options) => {
    try {
      const res = await send(payload, options);
      await logEmail(payload, res.error ? "failed" : "sent", res.error?.message ?? null, res.data?.id ?? null);
      return res;
    } catch (err) {
      await logEmail(payload, "failed", err instanceof Error ? err.message : String(err), null);
      throw err;
    }
  }) as typeof resend.emails.send;
  return resend;
}

async function logEmail(payload: { to: string | string[]; subject?: string; html?: string }, status: string, error: string | null, resendId: string | null) {
  try {
    await db.insert(emailLog).values({
      to: Array.isArray(payload.to) ? payload.to.join(", ") : payload.to,
      subject: payload.subject ?? "",
      status, error, resendId,
      html: typeof payload.html === "string" ? payload.html : null,
    });
  } catch (e) {
    console.error("email_log insert failed", e);
  }
}

const CLASS_LABELS: Record<string, string> = { twerk: "Twerk", highheels: "High Heels" };

function fmtDate(iso: string) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function fmtTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${m.toString().padStart(2, "0")} ${period}`;
}

type BookingEmailData = {
  firstName: string;
  email: string;
  classType: string;
  date: string;
  startTime: string;
  endTime: string;
  amountCents: number;
  bookingId: number;
  managementToken: string;
  /** Hall address for this class (classAddress()). */
  address: string;
};

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL || "https://bounce-lab.com";
}

/** Best-effort: never throws. A booking is confirmed by payment status, not by email delivery. */
export async function sendBookingConfirmationEmail(data: BookingEmailData): Promise<void> {
  const resend = client();
  if (!resend) return;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const manageUrl = `${siteUrl()}/manage-booking/${data.managementToken}`;
  const calUrl = buildGoogleCalendarUrl({
    title: `${classLabel} @ bounce lab`,
    date: data.date,
    startTime: data.startTime,
    endTime: data.endTime,
    details: `Your ${classLabel} class at bounce lab, ${data.address}. Manage your booking: ${manageUrl}`,
    location: data.address,
  });

  const html = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h2>Your class is booked!</h2>
      <p>Hi ${escapeHtml(data.firstName)}, you're all set for:</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0">
        <tr><td style="padding:6px 0;color:#666">Class</td><td style="padding:6px 0;font-weight:600">${classLabel}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Date</td><td style="padding:6px 0;font-weight:600">${fmtDate(data.date)}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Time</td><td style="padding:6px 0;font-weight:600">${fmtTime(data.startTime)} – ${fmtTime(data.endTime)}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Location</td><td style="padding:6px 0;font-weight:600">${escapeHtml(data.address)}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Amount paid</td><td style="padding:6px 0;font-weight:600">$${(data.amountCents / 100).toFixed(2)}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Reference</td><td style="padding:6px 0;font-weight:600">#${data.bookingId}</td></tr>
      </table>
      <p><a href="${directionsUrl(data.address)}" style="color:#C9A96E">Get Directions</a> &nbsp;·&nbsp; <a href="${calUrl}" style="color:#C9A96E">Add to Google Calendar</a></p>
      <p><a href="${manageUrl}" style="color:#C9A96E">Manage your booking</a> &nbsp;·&nbsp; <a href="${siteUrl()}/book?session=next&class=${data.classType}" style="color:#C9A96E">Book another class</a></p>
      <p style="color:#666;font-size:13px">Need to cancel or have a question? Reply to this email or contact us through the site.</p>
    </div>
  `;

  await resend.emails.send({
    from: FROM,
    to: data.email,
    subject: "Your class is booked!",
    html,
  }).catch(() => {});
}

type MonthlyPassEmailData = {
  firstName: string;
  email: string;
  classType: string;
  sessions: { date: string; startTime: string; endTime: string }[];
  amountCents: number;
  bookingId: number;
  managementToken: string;
  address: string;
};

/** Best-effort: never throws. A booking is confirmed by payment status, not by email delivery. */
export async function sendMonthlyPassConfirmationEmail(data: MonthlyPassEmailData): Promise<void> {
  const resend = client();
  if (!resend) return;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const manageUrl = `${siteUrl()}/manage-booking/${data.managementToken}`;
  const dateRows = data.sessions
    .map((s) => `<tr><td style="padding:6px 0;color:#666">${fmtDate(s.date)}</td><td style="padding:6px 0;font-weight:600">${fmtTime(s.startTime)} – ${fmtTime(s.endTime)}</td></tr>`)
    .join("");

  const html = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h2>Your Monthly Pass is booked!</h2>
      <p>Hi ${escapeHtml(data.firstName)}, you're all set for ${classLabel} — ${data.sessions.length} classes:</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0">
        ${dateRows}
      </table>
      <table style="width:100%;border-collapse:collapse;margin:16px 0">
        <tr><td style="padding:6px 0;color:#666">Location</td><td style="padding:6px 0;font-weight:600">${escapeHtml(data.address)}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Amount paid</td><td style="padding:6px 0;font-weight:600">$${(data.amountCents / 100).toFixed(2)}</td></tr>
        <tr><td style="padding:6px 0;color:#666">Reference</td><td style="padding:6px 0;font-weight:600">#${data.bookingId}</td></tr>
      </table>
      <p><a href="${directionsUrl(data.address)}" style="color:#C9A96E">Get Directions</a></p>
      <p style="color:#444;font-size:14px">${escapeHtml(passSwapNote(Object.entries(CLASS_LABELS).filter(([id]) => id !== data.classType).map(([, l]) => l).join(" or ")))}</p>
      <p><a href="${manageUrl}" style="color:#C9A96E">Manage your pass</a></p>
      <p style="color:#666;font-size:13px">Need to cancel or have a question? Reply to this email or contact us through the site.</p>
    </div>
  `;

  await resend.emails.send({
    from: FROM,
    to: data.email,
    subject: "Your Monthly Pass is booked!",
    html,
  }).catch(() => {});
}

export async function sendAdminMonthlyPassNotificationEmail(data: {
  firstName: string;
  lastName: string;
  classType: string;
  sessions: { date: string; startTime: string }[];
  amountCents: number;
  promoCode?: string;
}): Promise<void> {
  const resend = client();
  if (!resend || !ADMIN_EMAIL) return;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const dateList = data.sessions.map((s) => `${fmtDate(s.date)} @ ${fmtTime(s.startTime)}`).join("; ");
  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `New Monthly Pass — ${data.firstName} ${data.lastName} · ${classLabel}`,
    html: `<p><b>${escapeHtml(data.firstName)} ${escapeHtml(data.lastName)}</b> bought a <b>${classLabel} Monthly Pass</b> (${data.sessions.length} classes) — $${(data.amountCents / 100).toFixed(2)} paid${data.promoCode ? ` (promo ${escapeHtml(data.promoCode)})` : ""}.</p><p style="color:#666">${dateList}</p>`,
  }).catch(() => {});
}

export async function sendAdminBookingNotificationEmail(data: {
  firstName: string;
  lastName: string;
  classType: string;
  date: string;
  startTime: string;
  amountCents: number;
}): Promise<void> {
  const resend = client();
  if (!resend || !ADMIN_EMAIL) return;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `New Booking — ${data.firstName} ${data.lastName} · ${classLabel}`,
    html: `<p><b>${escapeHtml(data.firstName)} ${escapeHtml(data.lastName)}</b> booked <b>${classLabel}</b> on ${fmtDate(data.date)} at ${fmtTime(data.startTime)} — $${(data.amountCents / 100).toFixed(2)} paid.</p>`,
  }).catch(() => {});
}

export type ReminderEmailData = {
  firstName: string;
  email: string;
  classType: string;
  date: string;
  startTime: string;
  endTime: string;
  managementToken: string;
  address: string;
};

/** Day-before reminder. The address is read at send time, so a hall change in admin reaches
 * everyone already booked. Returns true only when Resend accepted the email. */
export async function sendReminderEmail(data: ReminderEmailData): Promise<boolean> {
  const resend = client();
  if (!resend) return false;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const manageUrl = `${siteUrl()}/manage-booking/${data.managementToken}`;
  const street = data.address.split(",")[0];

  const res = await resend.emails.send({
    from: FROM,
    to: data.email,
    subject: `Tomorrow: ${classLabel} at ${fmtTime(data.startTime)} — ${street}`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111">
        <h2>See you tomorrow, ${escapeHtml(data.firstName)}!</h2>
        <p><b>${classLabel}</b> — ${fmtDate(data.date)}, ${fmtTime(data.startTime)} – ${fmtTime(data.endTime)}</p>
        <p style="font-size:16px"><b>Where:</b> ${escapeHtml(data.address)}</p>
        <p style="color:#666;font-size:13px">Heads up: Twerk and Heels classes are held in two different studios, so please check the address above before you go.</p>
        <p><a href="${directionsUrl(data.address)}" style="color:#C9A96E">Get Directions</a></p>
        <p><a href="${manageUrl}" style="color:#C9A96E">Manage your booking</a></p>
        <p style="margin-top:20px"><a href="${siteUrl()}/book?class=${data.classType}" style="display:inline-block;background:#E8167A;color:#fff;text-decoration:none;padding:12px 22px;font-size:12px;letter-spacing:.12em;text-transform:uppercase">Save a spot for next week</a></p>
      </div>
    `,
  }).catch(() => null);
  return !!res && !res.error;
}

/** "Thanks for your first class" email (copy built in lib/followupCopy.ts). */
export async function sendFollowupEmail(to: string, subject: string, html: string): Promise<boolean> {
  const resend = client();
  if (!resend) return false;
  const res = await resend.emails.send({ from: FROM, to, subject, html }).catch(() => null);
  return !!res && !res.error;
}

/** Security / abuse alert to the studio's admin inbox (same address as booking notifications). */
export async function sendAdminAlertEmail(subject: string, body: string): Promise<void> {
  const resend = client();
  if (!resend || !ADMIN_EMAIL) return;
  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `⚠️ ${subject}`,
    html: `<div style="font-family:sans-serif;max-width:520px;color:#111"><p>${escapeHtml(body)}</p><p style="color:#666;font-size:12px">Automatic alert from bounce-lab.com</p></div>`,
  }).catch(() => {});
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// ─── 12-Class Dance Challenge ────────────────────────────────────────────────────────────────
// A pass = 12 classes on a balance; the student books the dates they want on their challenge page.

type ChallengeSession = { date: string; startTime: string; endTime: string; classType: string };

const BTN = "display:inline-block;background:#E8167A;color:#fff;text-decoration:none;padding:13px 24px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;font-weight:700";

function progressBar(done: number, total: number, nextIndex: number | null) {
  const cells = Array.from({ length: total }, (_, i) => {
    const bg = i < done ? "#E8167A" : i === nextIndex ? "#111" : "#EEE";
    return `<td style="height:8px;background:${bg};padding:0"></td><td style="width:3px;padding:0"></td>`;
  }).join("");
  return `<table style="width:100%;border-collapse:collapse;margin:8px 0 18px"><tr>${cells}</tr></table>`;
}

const HOW_IT_WORKS = `<ul style="color:#333;font-size:14px;line-height:1.7;padding-left:18px">
    <li>Twerk, High Heels or both: book the classes you like, once or twice a week, on your challenge page.</li>
    <li>Plans changed? Cancel a class up to 2 hours before and it goes back to your balance.</li>
    <li>You have 15 weeks from your first class to use all 12.</li>
    <li>Can't continue later? Pass the rest of your classes to a friend from the same page.</li>
  </ul>`;

/** After a challenge purchase. Best-effort: never throws. */
export async function sendChallengeConfirmationEmail(data: {
  firstName: string; email: string; amountCents: number; bookingId: number; managementToken: string; refundUntilLabel: string;
}): Promise<void> {
  const resend = client();
  if (!resend) return;
  const manageUrl = `${siteUrl()}/manage-booking/${data.managementToken}`;
  const html = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h2 style="margin-bottom:4px">You're in, ${escapeHtml(data.firstName)}! ✨</h2>
      <p style="margin-top:0;color:#E8167A;font-weight:700">12-Class Dance Challenge</p>
      <p>12 classes are waiting for you. One promise to yourself. Now pick your first class:</p>
      <p style="margin:22px 0"><a href="${manageUrl}" style="${BTN}">Book my classes</a></p>
      ${HOW_IT_WORKS}
      <p style="color:#111;font-size:14px;line-height:1.5;background:#F6F1EA;padding:12px 14px"><b>Changed your mind?</b> No stress: you can cancel for a full refund until <b>${escapeHtml(data.refundUntilLabel)}</b> (30 minutes after buying) on <a href="${manageUrl}" style="color:#E8167A">your challenge page</a>. After that the challenge is non-refundable.</p>
      <p style="color:#666;font-size:13px">Keep this email: the button above is your personal link to book classes, track your progress and manage everything.</p>
      <p style="color:#666;font-size:13px">Amount paid: $${(data.amountCents / 100).toFixed(2)} · Reference #${data.bookingId}</p>
      <p style="color:#666;font-size:13px">See you on the floor,<br>Iryna · bounce lab</p>
    </div>`;
  await resend.emails.send({ from: FROM, to: data.email, subject: "You're in: 12-Class Dance Challenge ✨ Book your first class", html }).catch(() => {});
}

/** To the friend who received the rest of someone's challenge. */
export async function sendChallengeTransferEmail(data: {
  firstName: string; email: string; fromName: string; managementToken: string; classesGiven: number;
  booked: ChallengeSession[]; addresses: Record<string, string>;
}): Promise<boolean> {
  const resend = client();
  if (!resend) return false;
  const manageUrl = `${siteUrl()}/manage-booking/${data.managementToken}`;
  const bookedRows = data.booked.length
    ? `<p style="margin-bottom:4px">Already booked for you:</p><ul style="margin-top:0;font-size:14px;line-height:1.7;padding-left:18px">${data.booked
        .map((s) => `<li><b>${fmtDate(s.date)}</b>, ${fmtTime(s.startTime)} · ${CLASS_LABELS[s.classType] ?? s.classType} · ${escapeHtml(data.addresses[s.classType] ?? "")}</li>`).join("")}</ul>`
    : "";
  const html = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h2 style="margin-bottom:4px">Hi ${escapeHtml(data.firstName)}, a gift from ${escapeHtml(data.fromName)} 🤍</h2>
      <p style="margin-top:0">${escapeHtml(data.fromName)} passed you ${data.classesGiven} dance class${data.classesGiven === 1 ? "" : "es"} at bounce lab. No dance experience needed: just show up, have fun, and enjoy the process.</p>
      ${bookedRows}
      <p style="margin:22px 0"><a href="${manageUrl}" style="${BTN}">See my classes</a></p>
      ${HOW_IT_WORKS}
      <p style="color:#666;font-size:13px">See you on the floor,<br>Iryna · bounce lab</p>
    </div>`;
  const res = await resend.emails.send({ from: FROM, to: data.email, subject: `${data.fromName} passed you dance classes at bounce lab 🤍`, html }).catch(() => null);
  return !!res && !res.error;
}

/** Day-before reminder for a challenge class: progress instead of "save a spot for next week". */
export async function sendChallengeReminderEmail(data: {
  firstName: string; email: string; classType: string; date: string; startTime: string; endTime: string;
  managementToken: string; address: string; classNumber: number; total: number; done: number; milestone: string;
}): Promise<boolean> {
  const resend = client();
  if (!resend) return false;
  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const manageUrl = `${siteUrl()}/manage-booking/${data.managementToken}`;
  const milestone = data.milestone.charAt(0).toUpperCase() + data.milestone.slice(1);
  const res = await resend.emails.send({
    from: FROM,
    to: data.email,
    subject: `Tomorrow: ${classLabel} at ${fmtTime(data.startTime)} · class ${data.classNumber} of ${data.total} ✨`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111">
        <h2 style="margin-bottom:4px">See you tomorrow, ${escapeHtml(data.firstName)}!</h2>
        <p style="margin:0;color:#E8167A;font-weight:700">${milestone}: ${data.done} of ${data.total} done</p>
        ${progressBar(data.done, data.total, data.classNumber - 1)}
        <p><b>${classLabel}</b> — ${fmtDate(data.date)}, ${fmtTime(data.startTime)} – ${fmtTime(data.endTime)}</p>
        <p style="font-size:16px"><b>Where:</b> ${escapeHtml(data.address)}</p>
        <p style="color:#666;font-size:13px">Heads up: Twerk and Heels classes are held in two different studios, so please check the address above before you go.</p>
        <p><a href="${directionsUrl(data.address)}" style="color:#C9A96E">Get Directions</a></p>
        <p style="margin-top:20px"><a href="${manageUrl}" style="${BTN}">See my challenge</a></p>
        <p style="color:#666;font-size:13px">Can't make it? Cancel up to 2 hours before on <a href="${manageUrl}" style="color:#E8167A">your challenge page</a> and the class goes back to your balance.</p>
      </div>`,
  }).catch(() => null);
  return !!res && !res.error;
}

export async function sendAdminChallengeNotificationEmail(data: {
  firstName: string; lastName: string; phone: string; amountCents: number; passesLeftText: string;
}): Promise<void> {
  const resend = client();
  if (!resend || !ADMIN_EMAIL) return;
  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `New 12-Class Challenge — ${data.firstName} ${data.lastName}`,
    html: `<div style="font-family:sans-serif;max-width:520px;color:#111">
      <p><b>${escapeHtml(data.firstName)} ${escapeHtml(data.lastName)}</b> (${escapeHtml(data.phone)}) bought the 12-Class Dance Challenge — $${(data.amountCents / 100).toFixed(2)}. They book their classes themselves; you'll see them in the roster and in Admin → 12-Class Challenge.</p>
      <p>${escapeHtml(data.passesLeftText)}</p></div>`,
  }).catch(() => {});
}

/** Right after "Remind me" on the challenge page (before sign-ups open). Best-effort: never throws. */
export async function sendChallengeWaitlistEmail(data: {
  name: string | null; email: string; price: number; classes: number; totalPasses: number; salesOpen: string; starts: string;
}): Promise<void> {
  const resend = client();
  if (!resend) return;
  const longDate = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric" });
  const hi = data.name?.trim() ? `Hi ${escapeHtml(data.name.trim().split(" ")[0])}!` : "Hi there!";
  const html = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111;line-height:1.5">
      <h2 style="margin-bottom:12px">${hi}</h2>
      <p>You're on the list. On ${longDate(data.salesOpen)} we'll email you the moment sign-ups open.</p>
      <p>Only ${data.totalPasses} passes, so keep an eye on your inbox 🤍</p>
      <p>${data.classes} classes, $${data.price}, Twerk, High Heels or both. Classes start ${longDate(data.starts)}.</p>
      <p style="margin:22px 0"><a href="${siteUrl()}/new-year-challenge" style="${BTN}">See the challenge</a></p>
      <p style="color:#666;font-size:13px">See you on the floor,<br>Iryna · bounce lab</p>
    </div>`;
  await resend.emails.send({ from: FROM, to: data.email, subject: "You're on the list ✨ 12-Class Dance Challenge", html }).catch(() => {});
}

// ─── Challenge campaign (Jan 5 "sign-ups are open", Jan 20 "2 days left") ───────────────────

export type ChallengeCampaign = "open" | "last";

export const CHALLENGE_CAMPAIGN_SUBJECT: Record<ChallengeCampaign, string> = {
  open: "It's open: 12-Class Dance Challenge ✨ only 10 passes",
  last: "2 days left: 12-Class Dance Challenge",
};

/** One campaign email. Returns true when Resend accepted it. */
export async function sendChallengeCampaignEmail(data: {
  kind: ChallengeCampaign; name: string | null; email: string; price: number; classes: number; validWeeks: number;
  starts: string; salesClose: string; passesLeft: number; totalPasses: number; refundMinutes: number;
  unsubscribeUrl: string; studioAddress: string;
}): Promise<boolean> {
  const resend = client();
  if (!resend) return false;
  const day = (iso: string, weekday = false) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", ...(weekday ? { weekday: "long" } : {}) });
  const hi = data.name?.trim() ? `Hi ${escapeHtml(data.name.trim().split(" ")[0])}!` : "Hi there!";
  const url = `${siteUrl()}/new-year-challenge?utm_source=email&utm_medium=email&utm_campaign=ny_${data.kind}#signup`;
  const passes = data.passesLeft >= data.totalPasses ? `Only ${data.totalPasses} passes` : `Only ${data.passesLeft} pass${data.passesLeft === 1 ? "" : "es"} left`;
  const body = data.kind === "open"
    ? `<p>Sign-ups for the New Year 12-Class Dance Challenge are open.</p>
      <p>${data.classes} classes for $${data.price} ($${Math.round(data.price / data.classes)} a class). Twerk, High Heels or both, you pick the dates. Classes start ${day(data.starts)}, and you have ${data.validWeeks} weeks from your first class.</p>
      <p><b>${passes}</b>, and sign-ups close ${day(data.salesClose)}.</p>`
    : `<p>Quick reminder: sign-ups for the 12-Class Dance Challenge close on <b>${day(data.salesClose, true)}</b>.</p>
      <p><b>${passes}.</b></p>
      <p>${data.classes} classes for $${data.price}, Twerk, High Heels or both, you pick the dates. Classes start this week, so you can join and come to your first class right away.</p>`;
  const html = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#111;line-height:1.5">
      <h2 style="margin-bottom:12px">${hi}</h2>
      ${body}
      <p style="margin:22px 0"><a href="${url}" style="${BTN}">Join the Challenge</a></p>
      <p style="color:#666;font-size:13px">Changed your mind after buying? Full refund within ${data.refundMinutes} minutes.</p>
      <p style="color:#666;font-size:13px">See you on the floor,<br>Iryna · bounce lab</p>
      <p style="color:#999;font-size:11px;margin-top:28px;border-top:1px solid #eee;padding-top:12px">You're getting this because you took a class at bounce lab or asked us to remind you. <a href="${data.unsubscribeUrl}" style="color:#999">Unsubscribe</a><br>bounce lab · ${escapeHtml(data.studioAddress)}</p>
    </div>`;
  const res = await resend.emails.send({
    from: FROM, to: data.email, subject: CHALLENGE_CAMPAIGN_SUBJECT[data.kind], html,
    headers: { "List-Unsubscribe": `<${data.unsubscribeUrl}>` },
  }).catch(() => null);
  return !!res && !res.error;
}
