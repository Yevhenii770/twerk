/**
 * New Year 12-Class Dance Challenge (Jan 2027). Owner decisions 2026-12-25:
 * $240 buys 12 classes on a balance. The student books the classes they want themselves — any
 * Twerk or High Heels class, once or twice a week, whatever suits them — within 15 weeks of their
 * first class. Sign-ups Jan 5–22 (teaser + "remind me" before that), classes resume Jan 21, only
 * 10 passes in total, full refund only in the first 30 minutes (challengeRefundCheck), the rest
 * of the balance can be passed to a friend.
 *
 * Data (no migration): one bookings row with booking_type 'challenge_pass' = the purchase
 * (payment, buyer, private link); every class they book = a normal session booking with
 * booking_type 'challenge' on the same payment + group. Balance = 12 − active class bookings.
 */
export const CHALLENGE = {
  name: '12-Class Dance Challenge',
  classes: 12,
  price: 240,
  validWeeks: 15,
  salesOpen: '2027-01-05',
  salesClose: '2027-01-22',
  totalPasses: 10,
  starts: '2027-01-21',
} as const

/** Self-service: a booked class can be cancelled (back to the balance) until this many hours before it starts. */
export const CHALLENGE_CANCEL_HOURS = 2
export type ChallengePhase = 'before' | 'open' | 'closed'

export const challengePerClass = () => CHALLENGE.price / CHALLENGE.classes

/** Where we are in the campaign, by the studio's (Portland) calendar date. In development,
 * CHALLENGE_PHASE=before|open|closed forces a phase so every state can be reviewed locally. */
export function challengePhase(todayIso: string): ChallengePhase {
  const forced = process.env.NODE_ENV !== 'production' ? process.env.CHALLENGE_PHASE : undefined
  if (forced === 'before' || forced === 'open' || forced === 'closed') return forced
  if (todayIso < CHALLENGE.salesOpen) return 'before'
  if (todayIso <= CHALLENGE.salesClose) return 'open'
  return 'closed'
}

/** Same 12 classes bought other ways, from live prices: an honest comparison instead of a made-up "was" price. */
export function challengeCompare(dropin: number, monthly: number | null, passSize: number) {
  const viaDropin = dropin * CHALLENGE.classes
  const viaMonthly = monthly != null ? (CHALLENGE.classes / passSize) * monthly : null
  return { viaDropin, viaMonthly, saveVsMonthly: viaMonthly != null ? viaMonthly - CHALLENGE.price : null, saveVsDropin: viaDropin - CHALLENGE.price }
}

/** Passes still for sale: 10 in total across the whole challenge (a "Both" pass is one pass). */
export function spotsLeft(sold: number): number {
  return Math.max(0, CHALLENGE.totalPasses - sold)
}

/** "Only 10 passes available" until the first sale, then the real number left. */
export function spotsLabel(left: number): string {
  if (left <= 0) return 'Sold out'
  if (left >= CHALLENGE.totalPasses) return `Only ${CHALLENGE.totalPasses} passes available`
  return `Only ${left} pass${left === 1 ? '' : 'es'} left`
}

/** Last day a pass can be used: 15 weeks from the student's first class. */
export function validUntil(firstClassIso: string): string {
  const d = new Date(firstClassIso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + CHALLENGE.validWeeks * 7 - 1)
  return d.toISOString().slice(0, 10)
}

export type ProgressItem = { date: string; attended: boolean | null }

/** A class counts as done when the admin marked it attended, or it's in the past and wasn't marked a no-show. */
export function challengeProgress(items: ProgressItem[], todayIso: string, total: number = items.length) {
  const done = items.filter(i => i.attended === true || (i.attended === null && i.date < todayIso)).length
  const milestone = total > 0 && done >= total ? 'you did it! 🎉' : total > 0 && done >= total / 2 ? 'halfway there 💪' : done >= 3 ? 'the habit is forming ✨' : done >= 1 ? 'great start 🤍' : 'let’s do this ✨'
  return { done, total, milestone }
}

export function fmtShort(isoDate: string, withDay = false) {
  return new Date(isoDate + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(withDay ? { weekday: 'short' } : {}) })
}


// ─── Refund: 30 minutes after paying, then final (owner 2026-12-25) ───────────────────────

export const CHALLENGE_REFUND_MINUTES = 30

export type ChallengeRefundBlock = 'expired' | 'class_started' | 'transferred' | 'already_refunded_before'

/**
 * Pure rule for the challenge's "changed my mind" refund. Abuse guards:
 *  - only within 30 min of paying (server clock, from the booking row; the 24h-before-class
 *    rule of drop-ins does NOT apply — otherwise people could hold one of the 10 passes for weeks);
 *  - never once the first class has started (pay at 6:50, dance, refund at 7:15);
 *  - never after the classes were passed to a friend (the friend has them; the money would
 *    go back to the original card);
 *  - once per person: someone who already got a challenge refund (same email, phone or card)
 *    buys their next pass as final — so nobody can keep grabbing and releasing passes.
 */
export function challengeRefundCheck(p: {
  paidAt: Date; firstClassStart: Date | null; transferred: boolean; refundedBefore: boolean; now?: Date
}): { ok: true; until: Date } | { ok: false; reason: ChallengeRefundBlock } {
  const now = p.now ?? new Date()
  const until = new Date(p.paidAt.getTime() + CHALLENGE_REFUND_MINUTES * 60_000)
  if (p.refundedBefore) return { ok: false, reason: 'already_refunded_before' }
  if (p.transferred) return { ok: false, reason: 'transferred' }
  if (p.firstClassStart && now >= p.firstClassStart) return { ok: false, reason: 'class_started' }
  if (now >= until) return { ok: false, reason: 'expired' }
  return { ok: true, until }
}

export const CHALLENGE_REFUND_MESSAGE: Record<ChallengeRefundBlock, string> = {
  expired: `Refunds are only available within ${CHALLENGE_REFUND_MINUTES} minutes of purchase. You can still pass your remaining classes to a friend from this page.`,
  class_started: 'Your first class has already started, so the challenge can no longer be refunded. You can pass your remaining classes to a friend from this page.',
  transferred: 'These classes were passed on to a friend, so the challenge can no longer be refunded.',
  already_refunded_before: 'You already used the one-time challenge refund, so this pass is final. You can pass your remaining classes to a friend from this page.',
}

/** One line used on the page, at checkout and in emails. */
export const CHALLENGE_REFUND_LINE = `Full refund within ${CHALLENGE_REFUND_MINUTES} minutes of purchase. After that it’s non-refundable, but you can pass it to a friend.`

// ─── Balance ──────────────────────────────────────────────────────────────────────────────

export type ChallengeClass = { id: number; date: string; startTime: string; status: string; attended: boolean | null }

/**
 * The student's balance from their class bookings (status 'paid' = booked/used; cancelled ones
 * gave the class back). Valid until: 15 weeks from the first booked class.
 */
export function challengeBalance(classes: ChallengeClass[], todayIso: string, total: number = CHALLENGE.classes) {
  const active = classes.filter(c => c.status === 'paid').sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
  const done = active.filter(c => c.attended === true || (c.attended === null && c.date < todayIso))
  const missed = active.filter(c => c.attended === false && c.date < todayIso)
  const upcoming = active.filter(c => c.date >= todayIso && c.attended !== true)
  const first = active[0]?.date ?? null
  return {
    total,
    done: done.length,
    missed: missed.length,
    upcoming,
    left: Math.max(0, total - active.length),
    firstDate: first,
    validUntil: first ? validUntil(first) : null,
  }
}

/** Can this session be booked with the pass? (Balance, validity window, no double booking.) */
export function canBookChallengeClass(p: {
  balance: ReturnType<typeof challengeBalance>; sessionDate: string; alreadyBooked: boolean
}): { ok: true } | { ok: false; error: string } {
  if (p.alreadyBooked) return { ok: false, error: 'You’re already booked in this class.' }
  if (p.balance.left <= 0) return { ok: false, error: 'All 12 classes are booked. Cancel one to pick another date.' }
  // All booked classes, including this one, must fit in 15 weeks from the earliest of them.
  const booked = p.balance.upcoming.map(c => c.date).concat(p.balance.firstDate ? [p.balance.firstDate] : [], p.sessionDate).sort()
  const until = validUntil(booked[0])
  if (booked[booked.length - 1] > until) return { ok: false, error: `Your challenge is valid until ${fmtShort(until)}.` }
  return { ok: true }
}

/** Self-service cancel of a booked class: back to the balance until CHALLENGE_CANCEL_HOURS before it starts. */
export function canCancelChallengeClass(classStart: Date, now: Date = new Date()): boolean {
  return classStart.getTime() - now.getTime() >= CHALLENGE_CANCEL_HOURS * 3_600_000
}
