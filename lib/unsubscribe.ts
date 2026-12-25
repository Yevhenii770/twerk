import crypto from "crypto";

/** Signed unsubscribe links: the token proves the link came from our email, so nobody can unsubscribe others. */
function key() {
  return process.env.JWT_SECRET || process.env.CRON_SECRET || "dev-unsubscribe";
}

export function unsubscribeToken(email: string): string {
  return crypto.createHmac("sha256", key()).update(email.trim().toLowerCase()).digest("base64url").slice(0, 32);
}

export function unsubscribeUrl(email: string): string {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://bounce-lab.com";
  const e = email.trim().toLowerCase();
  return `${site}/unsubscribe?e=${encodeURIComponent(e)}&t=${unsubscribeToken(e)}`;
}

export function validUnsubscribe(email: string, token: string): boolean {
  const a = Buffer.from(unsubscribeToken(email));
  const b = Buffer.from(token || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
