import type { Booking, ClassSession } from '@/db/schema'
import { CHALLENGE, CHALLENGE_CANCEL_HOURS, canCancelChallengeClass, challengeBalance, fmtShort } from '@/lib/challenge'
import { classStartUtc } from '@/lib/studioTime'
import { STUDIO_PHONE, directionsUrl } from '@/lib/studio'
import ChallengeTransferForm from '@/components/ChallengeTransferForm'
import ChallengeCancel from '@/components/ChallengeCancel'
import ChallengeBooker, { type BookableSession, type BookedClass } from '@/components/ChallengeBooker'

function milestoneFor(done: number, total: number) {
  if (total > 0 && done >= total) return 'you did it! 🎉'
  if (done >= total / 2) return 'halfway there 💪'
  if (done >= 3) return 'the habit is forming ✨'
  if (done >= 1) return 'great start 🤍'
  return 'let’s do this ✨'
}

/**
 * The student's private 12-Class Challenge page (the link in every email): balance and progress,
 * booked classes (cancel up to 2h before → back to the balance), every upcoming class to book,
 * "pass it to a friend", and — only in the first 30 minutes after buying — "cancel & full refund".
 */
export default function ChallengeView({ token, me, pass, groupId, classes, sessions, addresses, today, fresh, refundUntil = null }: {
  token: string
  me: Booking
  pass: Booking | null
  groupId: string | null
  classes: { booking: Booking; session: ClassSession }[]
  sessions: BookableSession[]
  addresses: Record<string, string>
  today: string
  fresh: boolean
  refundUntil?: string | null
}) {
  const name = me.firstName || me.name.split(' ')[0]

  if (pass && (pass.status === 'refunded' || pass.status === 'refund_review')) {
    return (
      <section style={{ paddingTop: 40, minHeight: '70vh' }}>
        <div style={{ maxWidth: 520, margin: '0 auto', padding: '48px 24px', textAlign: 'center' }}>
          <p className="mk-eyebrow">{CHALLENGE.name}</p>
          <h1 className="mk-section-title">Your challenge was cancelled</h1>
          <p className="mk-section-body" style={{ marginTop: 12 }}>{pass.status === 'refunded' ? 'Your full refund is on its way back to your card (banks usually show it within 5–10 business days).' : 'We’ll process your refund shortly.'} Hope to see you on the dance floor another time 🤍</p>
          <p style={{ marginTop: 20 }}><a href="/book" style={{ color: 'var(--pink)' }}>Book a single class →</a></p>
        </div>
      </section>
    )
  }

  const bal = challengeBalance(classes.map(c => ({ id: c.booking.id, date: c.session.date, startTime: c.session.startTime, status: c.booking.status, attended: c.booking.attended })), today)
  const pct = Math.round((bal.done / bal.total) * 100)
  // Only this person's own classes are listed (after a transfer, the friend has their own page).
  const mine = classes.filter(c => c.booking.bookingGroupId === groupId && c.booking.status === 'paid')
  const booked: BookedClass[] = mine
    .filter(c => c.session.date >= today && c.booking.attended !== true)
    .sort((a, b) => a.session.date.localeCompare(b.session.date) || a.session.startTime.localeCompare(b.session.startTime))
    .map(c => ({ bookingId: c.booking.id, sessionId: c.session.id, date: c.session.date, startTime: c.session.startTime, endTime: c.session.endTime, classType: c.session.classType, canCancel: canCancelChallengeClass(classStartUtc(c.session.date, c.session.startTime)) }))
  const history = mine.filter(c => !(c.session.date >= today && c.booking.attended !== true))
    .sort((a, b) => a.session.date.localeCompare(b.session.date))
  const receivedFrom = pass?.adminNotes?.startsWith('Challenge passed on by') ? pass.adminNotes.replace('Challenge passed on by ', '').replace(/ on \d{4}-\d{2}-\d{2}$/, '') : null
  const passedOn = !pass ? (mine[0]?.booking.adminNotes ?? null) : null

  return (
    <section style={{ paddingTop: 40, minHeight: '100vh' }}>
      <div className="cv">
        <p className="mk-eyebrow" style={{ textAlign: 'center' }}>{CHALLENGE.name}</p>
        <h1 className="mk-section-title" style={{ textAlign: 'center' }}>
          {fresh ? <>You’re in, {name}! ✨</> : <>Hi {name}, {milestoneFor(bal.done, bal.total)}</>}
        </h1>
        {receivedFrom && <p className="cv-gift">A gift from {receivedFrom} 🤍</p>}

        <div className="cv-ring" style={{ ['--p' as string]: `${pct}%` }}>
          <div className="cv-ring-in"><b>{bal.done}</b><span>of {bal.total} classes done</span></div>
        </div>
        <div className="cv-dots" aria-label={`${bal.done} done, ${bal.upcoming.length} booked, ${bal.left} left to book`}>
          {Array.from({ length: bal.total }, (_, i) => {
            const cls = i < bal.done ? ' is-done' : i < bal.done + bal.upcoming.length ? ' is-booked' : ''
            return <span key={i} className={`cv-dot${cls}`}>{i < bal.done ? '✓' : i + 1}</span>
          })}
        </div>
        <p className="cv-stats"><b>{bal.done}</b> done · <b>{bal.upcoming.length}</b> booked · <b>{bal.left}</b> left to book</p>
        {bal.validUntil && <p className="cv-note" style={{ marginTop: 4 }}>Valid until {fmtShort(bal.validUntil)} (15 weeks from your first class)</p>}

        {pass && (
          <ChallengeBooker
            token={token}
            booked={booked}
            sessions={sessions}
            addresses={addresses}
            left={bal.left}
            fresh={fresh}
          />
        )}

        {history.length > 0 && (
          <details className="cv-history">
            <summary>Your past classes ({history.length})</summary>
            <ul>
              {history.map(c => (
                <li key={c.booking.id}>{fmtShort(c.session.date, true)} · {c.session.classType === 'twerk' ? 'Twerk' : 'High Heels'} · {c.booking.attended === false ? 'missed' : '✓'}</li>
              ))}
            </ul>
          </details>
        )}

        <p className="cv-note">
          Can’t make a class? Cancel up to {CHALLENGE_CANCEL_HOURS} hours before and it goes back to your balance. Last-minute change? Text us at <a href={`sms:${STUDIO_PHONE.replace(/\D/g, '')}`}>{STUDIO_PHONE}</a>.
        </p>
        <p className="cv-note" style={{ marginTop: 6 }}>
          Heads up: Twerk and High Heels are in two different studios. <a href={directionsUrl(addresses.twerk ?? '')} target="_blank" rel="noopener">Twerk directions</a> · <a href={directionsUrl(addresses.highheels ?? '')} target="_blank" rel="noopener">High Heels directions</a>
        </p>
        {passedOn && <p className="cv-note">{passedOn.replace(/ on \d{4}-\d{2}-\d{2}$/, '')}.</p>}

        {pass && refundUntil && <ChallengeCancel token={token} until={refundUntil} />}
        {pass && (bal.left + booked.length) > 0 && <div style={{ marginTop: 20 }}><ChallengeTransferForm token={token} remaining={bal.left + booked.length} /></div>}

        <p style={{ fontSize: 12, color: 'var(--mid)', marginTop: 32, textAlign: 'center' }}>
          Reference #{pass?.id ?? me.id} · Questions? <a href="/contact" style={{ color: 'var(--pink)' }}>Contact us</a>
        </p>
      </div>
      <style>{`
        .cv{max-width:560px;margin:0 auto;padding:48px 20px 80px;}
        .cv-gift{text-align:center;color:var(--pink);font-weight:600;font-size:14px;margin-top:10px;}
        .cv-ring{width:170px;height:170px;margin:28px auto 22px;border-radius:50%;background:conic-gradient(var(--pink) var(--p),var(--border) 0);display:flex;align-items:center;justify-content:center;}
        .cv-ring-in{width:138px;height:138px;border-radius:50%;background:var(--cream);display:flex;flex-direction:column;align-items:center;justify-content:center;}
        .cv-ring-in b{font-family:var(--font-cormorant);font-style:italic;font-weight:400;font-size:56px;line-height:1.1;color:var(--dark);display:block;margin-bottom:2px;}
        .cv-ring-in span{font-size:11px;color:var(--mid);}
        .cv-dots{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:360px;margin:0 auto 12px;}
        .cv-dot{width:28px;height:28px;border-radius:50%;border:1.5px solid var(--border);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--mid);background:#fff;}
        .cv-dot.is-done{background:var(--pink);border-color:var(--pink);color:#fff;font-weight:700;}
        .cv-dot.is-booked{border-color:var(--dark);color:var(--dark);font-weight:700;}
        .cv-stats{text-align:center;font-size:14px;color:var(--dark);}
        .cv-note{font-size:13px;color:var(--mid);margin-top:16px;line-height:1.6;text-align:center;}
        .cv-note a{color:var(--pink);}
        .cv-history{margin-top:20px;font-size:13px;color:var(--mid);}
        .cv-history summary{cursor:pointer;padding:8px 0;}
        .cv-history ul{padding-left:18px;line-height:1.8;}
      `}</style>
    </section>
  )
}
