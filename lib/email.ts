import { Resend } from "resend";
import { buildGoogleCalendarUrl } from "@/lib/calendar";
import { directionsUrl, passSwapNote } from "@/lib/studio";

const FROM = process.env.EMAIL_FROM || "bounce lab <booking@bounce-lab.com>";
const ADMIN_EMAIL = process.env.ADMIN_NOTIFICATION_EMAIL;

function client(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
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
}): Promise<void> {
  const resend = client();
  if (!resend || !ADMIN_EMAIL) return;

  const classLabel = CLASS_LABELS[data.classType] ?? data.classType;
  const dateList = data.sessions.map((s) => `${fmtDate(s.date)} @ ${fmtTime(s.startTime)}`).join("; ");
  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `New Monthly Pass — ${data.firstName} ${data.lastName} · ${classLabel}`,
    html: `<p><b>${escapeHtml(data.firstName)} ${escapeHtml(data.lastName)}</b> bought a <b>${classLabel} Monthly Pass</b> (${data.sessions.length} classes) — $${(data.amountCents / 100).toFixed(2)} paid.</p><p style="color:#666">${dateList}</p>`,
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
