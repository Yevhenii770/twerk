/**
 * Where a visitor came from, as one short string saved on the booking (bookings.source).
 * Priority: our own ?from= tag > UTM tags > ad click ids > the referring site > "direct".
 *   utm:instagram/social/ny_challenge   ref:google.com   ads:google   from:qr-sign   direct
 * A " @/path" suffix records the first page they landed on.
 * Pure function so it can be unit-tested; the browser side lives in components/SourceTracker.tsx.
 */
export function describeVisit(url: string, referrer: string, ownHost = "bounce-lab.com"): string {
  let u: URL
  try { u = new URL(url) } catch { return "direct" }
  const p = u.searchParams
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40)
  const path = u.pathname === "/" ? "" : ` @${u.pathname.slice(0, 60)}`
  const from = p.get("from")
  if (from) return `from:${clean(from)}${path}`
  const src = p.get("utm_source")
  if (src) {
    const parts = [src, p.get("utm_medium") ?? "", p.get("utm_campaign") ?? ""].map(clean)
    while (parts.length > 1 && !parts.at(-1)) parts.pop()
    return `utm:${parts.join("/")}${path}`
  }
  if (p.get("gclid") || p.get("gbraid") || p.get("wbraid")) return `ads:google${path}`
  if (p.get("fbclid")) return `ref:facebook-instagram${path}`
  if (p.get("msclkid")) return `ads:bing${path}`
  if (referrer) {
    try {
      const host = new URL(referrer).hostname.replace(/^www\./, "")
      if (host && !host.endsWith(ownHost) && host !== u.hostname.replace(/^www\./, "")) return `ref:${clean(host)}${path}`
    } catch { /* bad referrer */ }
  }
  return `direct${path}`
}

/** Server side: keep only characters describeVisit produces. */
export function cleanSource(s?: string): string | null {
  const v = (s ?? "").toLowerCase().replace(/[^a-z0-9_.:/@ -]/g, "").trim().slice(0, 140)
  return v || null
}

const FROM_LABELS: Record<string, string> = {
  "email-followup": "thank-you email (came back)",
  "email-friend": "friend’s link in the thank-you email",
}

const REF_LABELS: [RegExp, string][] = [
  [/(^|\.)google\./, "Google (search or Maps)"],
  [/instagram|facebook/, "Instagram / Facebook"],
  [/chatgpt|openai/, "ChatGPT"],
  [/bing\.com/, "Bing"],
  [/perplexity/, "Perplexity"],
  [/yelp/, "Yelp"],
  [/tiktok/, "TikTok"],
  [/wellhub|gympass/, "Wellhub"],
]

/** The channel alone, for grouping in admin ("Instagram · ny_challenge", "Google (search or Maps)"). */
export function sourceChannel(src: string | null): string {
  if (!src) return "Not recorded"
  const s = src.split(" @")[0]
  if (s === "direct") return "Direct (typed or saved link)"
  if (s.startsWith("ads:")) return s === "ads:google" ? "Google Ads" : s === "ads:bing" ? "Bing Ads" : s
  if (s.startsWith("utm:")) {
    const [source, medium, campaign] = s.slice(4).split("/")
    const name = source === "instagram" ? "Instagram" : source === "google" ? "Google" : source === "email" ? "Email" : source
    return [name, medium && medium !== "social" ? medium : "", campaign].filter(Boolean).join(" · ")
  }
  const tag = s.startsWith("from:") ? s.slice(5) : s.startsWith("ref:") ? "" : s
  if (tag) return tag.startsWith("guide-") ? `guide “${tag.slice(6).replace(/-/g, " ")}”` : FROM_LABELS[tag] ?? tag
  const host = s.slice(4)
  return REF_LABELS.find(([re]) => re.test(host))?.[1] ?? host
}

/** Channel plus the first page they landed on, for one booking. */
export function sourceLabel(src: string): string {
  const page = src.split(" @")[1]
  return page ? `${sourceChannel(src)} → ${page}` : sourceChannel(src)
}
