import { db } from '@/db'
import { bookings, classSessions, payments } from '@/db/schema'
import { and, eq, ne, or, sql, type SQL } from 'drizzle-orm'
import { unstable_cache } from 'next/cache'
import { normEmail, normPhone } from '@/lib/abuse'
import { classStartUtc } from '@/lib/studioTime'
import { spotsLeft, challengeRefundCheck } from '@/lib/challenge'

/** Challenge passes sold, uncached (checkout uses this to enforce the 10-pass cap).
 * One purchase row per pass ('challenge_pass'); a transfer moves that row, so it never counts twice. */
export async function challengeTakenNow(): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(bookings)
    .where(and(eq(bookings.bookingType, 'challenge_pass'), ne(bookings.status, 'refunded')))
  return Number(row?.n ?? 0)
}

/** Passes left for pages (short cache, refreshed on every booking change). */
export const getChallengeSpotsLeft = unstable_cache(
  async () => spotsLeft(await challengeTakenNow()),
  ['challenge-spots-left'],
  { tags: ['bookings'], revalidate: 1800 }, // bookings tag is invalidated on every challenge purchase/refund
)

/**
 * Everything the 30-minute refund rule needs, read fresh (never cached): when it was bought,
 * the first booked class (all bookings on the payment, including any passed to a friend),
 * whether it was transferred, and whether this person already had a challenge refunded.
 */
export async function challengeRefundState(paymentId: number | null) {
  if (!paymentId) return { check: challengeRefundCheck({ paidAt: new Date(0), firstClassStart: null, transferred: true, refundedBefore: false }) }
  const rows = await db.select({ b: bookings, s: classSessions }).from(bookings)
    .leftJoin(classSessions, eq(bookings.sessionId, classSessions.id))
    .where(eq(bookings.paymentId, paymentId))
  const pass = rows.find(r => r.b.bookingType === 'challenge_pass')?.b
  const groups = new Set(rows.map(r => r.b.bookingGroupId))
  const transferred = groups.size > 1 || (pass?.adminNotes ?? '').toLowerCase().includes('passed on')
  const starts = rows.filter(r => r.s && r.b.status === 'paid').map(r => classStartUtc(r.s!.date, r.s!.startTime).getTime())
  const firstClassStart = starts.length ? new Date(Math.min(...starts)) : null
  const paidAt = pass?.createdAt ?? rows[0]?.b.createdAt ?? new Date(0)

  const [pay] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1)
  const who: SQL[] = []
  if (pay?.buyerEmail) who.push(eq(payments.buyerEmail, normEmail(pay.buyerEmail)))
  if (pay?.buyerPhone) who.push(eq(payments.buyerPhone, normPhone(pay.buyerPhone)))
  if (pay?.cardFingerprint) who.push(eq(payments.cardFingerprint, pay.cardFingerprint))
  let refundedBefore = false
  if (who.length) {
    const [prev] = await db.select({ id: payments.id }).from(payments)
      .innerJoin(bookings, eq(bookings.paymentId, payments.id))
      .where(and(or(...who), ne(payments.id, paymentId), eq(payments.status, 'refunded'), eq(bookings.bookingType, 'challenge_pass')))
      .limit(1)
    refundedBefore = Boolean(prev)
  }
  return { check: challengeRefundCheck({ paidAt, firstClassStart, transferred, refundedBefore }) }
}

/** Every class booked with this pass (all of the payment, incl. classes of a friend it was passed to). */
export async function challengeClassesOfPayment(paymentId: number | null) {
  if (!paymentId) return []
  return db.select({ b: bookings, s: classSessions }).from(bookings)
    .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
    .where(and(eq(bookings.paymentId, paymentId), eq(bookings.bookingType, 'challenge')))
}
