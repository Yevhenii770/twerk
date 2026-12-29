import { Suspense } from 'react'
import BookingFlow from '@/components/BookingFlow'
import type { Metadata } from 'next'
import { ensureUpcomingSessionsThrottled, getUpcomingSessions, findOffScheduleSessions } from '@/lib/sessions'
import { CLASS_STATIC, CLASS_IDS, type ClassId } from '@/lib/classes'
import { getClassSettings, getSchedule } from '@/lib/dal'
import type { ClassSession } from '@/db/schema'
import { classAddress } from '@/lib/studio'
import { getUpcomingClosures, closureNotice } from '@/lib/closures'
import { CHALLENGE, challengePhase, fmtShort } from '@/lib/challenge'
import { getChallengeSpotsLeft } from '@/lib/challengeData'
import { studioTodayIso } from '@/lib/studioTime'
import type { ChallengeOffer } from '@/components/BookingFlow'

export const metadata: Metadata = {
  title: "Book a Dance Class in Portland, OR",
  description: "Reserve your spot in a Twerk or High Heels class at bounce lab in Portland, Oregon. Pick a date, pay securely, and you're booked.",
  keywords: "book dance class Portland, reserve twerk class, book high heels class Portland, dance class booking Portland Oregon, drop-in dance class Portland",
  alternates: { canonical: "https://bounce-lab.com/book" },
  openGraph: {
    title: "Book a Class — bounce lab Portland",
    description: "Twerk · High Heels. Choose a date, pay securely, get confirmed instantly. Portland, Oregon.",
    url: "https://bounce-lab.com/book",
    images: [{ url: "/og-image-v2.jpg", width: 1200, height: 630, alt: "Book a dance class at bounce lab Portland" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Book a Dance Class — bounce lab Portland, OR",
    description: "Twerk · High Heels. Book your spot online in minutes.",
    images: ["/og-image-v2.jpg"],
  },
}

export default async function BookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const isChallengePlan = (await searchParams).plan === 'challenge'
  await ensureUpcomingSessionsThrottled()
  const [allSessions, classSettings, schedule, closureList] = await Promise.all([getUpcomingSessions(), getClassSettings(), getSchedule(), getUpcomingClosures()])
  // Sessions left at an old weekly slot after a schedule change are closed by updateSchedule —
  // hide them instead of showing a confusing "Sold Out" date that the class no longer runs on.
  const retired = new Set(findOffScheduleSessions(allSessions, schedule).filter(s => !s.bookingOpen).map(s => s.id))
  const sessions = allSessions.filter(s => !retired.has(s.id))

  const sessionsByClass: Record<string, ClassSession[]> = Object.fromEntries(CLASS_IDS.map(id => [id, []]))
  for (const s of sessions) {
    if (!sessionsByClass[s.classType]) sessionsByClass[s.classType] = []
    sessionsByClass[s.classType].push(s)
  }

  const monthlyPrices = Object.fromEntries(
    CLASS_IDS.map((id: ClassId) => [id, classSettings[id]?.monthlyPrice ?? CLASS_STATIC[id].monthly])
  ) as Record<ClassId, number | null>

  // The next upcoming session's own price is the true drop-in price a customer would actually
  // be charged — it's kept in sync with the admin's configured price (see updateDropinPrice),
  // so reading it here avoids the class picker showing a stale hardcoded default.
  const dropinPrices = Object.fromEntries(
    CLASS_IDS.map((id: ClassId) => [id, sessionsByClass[id]?.[0]?.price ?? CLASS_STATIC[id].dropin])
  ) as Record<ClassId, number>

  const addresses = Object.fromEntries(CLASS_IDS.map(id => [id, classAddress(id, classSettings)])) as Record<ClassId, string>

  // 12-Class Challenge: offered only while sign-ups are open (a balance of 12; dates picked after paying).
  const challenge: ChallengeOffer | undefined = challengePhase(studioTodayIso()) === 'open'
    ? { name: CHALLENGE.name, price: CHALLENGE.price, count: CHALLENGE.classes, validWeeks: CHALLENGE.validWeeks, closesLabel: fmtShort(CHALLENGE.salesClose), left: await getChallengeSpotsLeft() }
    : undefined
  const isChallenge = isChallengePlan && Boolean(challenge)

  return (
    <section style={{ minHeight: '100vh', paddingTop: 40 }}>
      <div className="book-head">
        <p className="mk-eyebrow">Reserve your spot</p>
        <h1 className="mk-section-title">Book a Class</h1>
        <p className="book-head-trust">{isChallenge ? 'Full refund within 30 minutes · Transferable to a friend · Secure payment by Square' : 'Free cancellation up to 24h before · Secure payment by Square · No experience needed'}</p>
        {closureList.map(c => (
          <p key={c.id} style={{ marginTop: 14, fontSize: 14, color: 'var(--pink)', fontWeight: 600 }}>🌴 {closureNotice(c)}</p>
        ))}
      </div>
      <Suspense fallback={<div style={{ padding: 48, color: 'var(--mid)', fontSize: 14 }}>Loading...</div>}>
        <BookingFlow sessionsByClass={sessionsByClass} monthlyPrices={monthlyPrices} dropinPrices={dropinPrices} addresses={addresses} challenge={challenge} />
      </Suspense>
    </section>
  )
}
