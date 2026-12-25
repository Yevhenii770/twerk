'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { cancelOwnBooking } from '@/app/actions/manageBooking'

/** First 30 minutes after buying a challenge: "Changed your mind? Full refund" with a live
 * countdown. Disappears by itself when time is up (the server re-checks everything anyway). */
export default function ChallengeCancel({ token, until }: { token: string; until: string }) {
  const router = useRouter()
  const deadline = new Date(until).getTime()
  const [left, setLeft] = useState(() => deadline - Date.now())
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    const t = setInterval(() => setLeft(deadline - Date.now()), 1000)
    return () => clearInterval(t)
  }, [deadline])

  if (left <= 0 && !error) return null
  const mins = Math.max(0, Math.floor(left / 60000))
  const secs = Math.max(0, Math.floor((left % 60000) / 1000))
  const untilLabel = new Date(until).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

  return (
    <div className="chc">
      <p className="chc-t">Changed your mind? No stress.</p>
      <p className="chc-s">You can cancel for a full refund until <b>{untilLabel}</b> ({mins}:{String(secs).padStart(2, '0')} left). The money goes straight back to your card.</p>
      {error && <p className="chc-err">{error}</p>}
      {!confirming ? (
        <button type="button" className="chc-btn" onClick={() => setConfirming(true)}>Cancel &amp; get a full refund</button>
      ) : (
        <div className="chc-row">
          <span>Cancel all 12 classes and refund the full $240?</span>
          <button type="button" className="chc-yes" disabled={pending} onClick={() => start(async () => {
            const r = await cancelOwnBooking(token)
            if (!r.success) { setError(r.error ?? 'Could not cancel'); setConfirming(false); return }
            router.refresh()
          })}>{pending ? 'Cancelling…' : 'Yes, refund me'}</button>
          <button type="button" className="chc-no" onClick={() => setConfirming(false)}>Keep my spot</button>
        </div>
      )}
      <style>{`
        .chc{border:1px solid var(--border);background:#fff;padding:16px 18px;margin-top:20px;text-align:left;}
        .chc-t{font-weight:700;font-size:14px;color:var(--dark);}
        .chc-s{font-size:13px;color:var(--mid);margin:4px 0 12px;line-height:1.5;}
        .chc-btn{background:none;border:1px solid var(--dark);padding:12px 16px;font-family:inherit;font-size:12px;cursor:pointer;color:var(--dark);}
        .chc-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;}
        .chc-yes{background:var(--pink);color:#fff;border:none;padding:12px 16px;font-family:inherit;font-size:12px;cursor:pointer;}
        .chc-no{background:none;border:none;text-decoration:underline;font-family:inherit;font-size:12px;color:var(--mid);cursor:pointer;padding:12px 4px;}
        .chc-err{font-size:12px;color:var(--pink);margin-bottom:8px;}
      `}</style>
    </div>
  )
}
