'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { bookChallengeClass, cancelChallengeClass } from '@/app/actions/challenge'
import { buildGoogleCalendarUrl } from '@/lib/calendar'

export type BookableSession = { id: number; date: string; startTime: string; endTime: string; classType: string; left: number }
export type BookedClass = { bookingId: number; sessionId: number; date: string; startTime: string; endTime: string; classType: string; canCancel: boolean }

const LABEL: Record<string, string> = { twerk: 'Twerk', highheels: 'High Heels' }
const day = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
function clock(t: string) {
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 === 0 ? 12 : h % 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h >= 12 ? 'PM' : 'AM'}`
}

/** Booked classes (with cancel) + every upcoming class to book with the pass. */
export default function ChallengeBooker({ token, booked, sessions, addresses, left, fresh }: {
  token: string; booked: BookedClass[]; sessions: BookableSession[]; addresses: Record<string, string>; left: number; fresh: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const bookedIds = new Set(booked.map(b => b.sessionId))
  const open = sessions.filter(s => !bookedIds.has(s.id))
  const list = showAll ? open : open.slice(0, 8)

  const act = (id: number, fn: () => Promise<{ success: boolean; error?: string }>, okText: string) => {
    setBusy(id); setMsg(null)
    start(async () => {
      const r = await fn()
      setMsg(r.success ? { ok: true, text: okText } : { ok: false, text: r.error ?? 'Something went wrong' })
      setBusy(null)
      if (r.success) router.refresh()
    })
  }

  return (
    <div className="cb">
      {msg && <p className={`cb-msg${msg.ok ? ' is-ok' : ''}`} role="status">{msg.text}</p>}

      <h2 className="cb-h">Your booked classes</h2>
      {booked.length === 0 ? (
        <p className="cb-empty">{fresh ? 'Pick your first class below 👇' : 'Nothing booked yet. Pick a class below 👇'}</p>
      ) : (
        <ul className="cb-list">
          {booked.map(b => {
            const addr = addresses[b.classType] ?? ''
            const cal = buildGoogleCalendarUrl({ title: `${LABEL[b.classType]} @ bounce lab`, date: b.date, startTime: b.startTime, endTime: b.endTime, details: `12-Class Dance Challenge class at bounce lab, ${addr}.`, location: addr })
            return (
              <li key={b.bookingId} className="cb-row cb-row--booked">
                <div>
                  <p className="cb-t">{day(b.date)} · {clock(b.startTime)}</p>
                  <p className="cb-s">{LABEL[b.classType]} · {addr.split(',')[0]} · <a href={cal} target="_blank" rel="noopener">Add to calendar</a></p>
                </div>
                {b.canCancel
                  ? <button type="button" className="cb-btn cb-btn--ghost" disabled={pending} onClick={() => act(b.sessionId, () => cancelChallengeClass(token, b.bookingId), 'Cancelled. The class is back on your balance.')}>{busy === b.sessionId ? '…' : 'Cancel'}</button>
                  : <span className="cb-tag">Booked ✓</span>}
              </li>
            )
          })}
        </ul>
      )}

      <h2 className="cb-h">Book a class <span>{left} left to book</span></h2>
      {left <= 0 ? (
        <p className="cb-empty">All your classes are booked. Cancel one above to pick another date.</p>
      ) : list.length === 0 ? (
        <p className="cb-empty">No classes open for booking right now. New dates appear every week.</p>
      ) : (
        <>
          <ul className="cb-list">
            {list.map(s => (
              <li key={s.id} className="cb-row">
                <div>
                  <p className="cb-t">{day(s.date)} · {clock(s.startTime)}</p>
                  <p className="cb-s">{LABEL[s.classType]} · {(addresses[s.classType] ?? '').split(',')[0]}{s.left > 0 && s.left <= 3 ? ` · only ${s.left} spot${s.left === 1 ? '' : 's'} left` : ''}</p>
                </div>
                {s.left > 0
                  ? <button type="button" className="cb-btn" disabled={pending} onClick={() => act(s.id, () => bookChallengeClass(token, s.id), `Booked: ${LABEL[s.classType]}, ${day(s.date)} ✨`)}>{busy === s.id ? '…' : 'Book'}</button>
                  : <span className="cb-tag">Full</span>}
              </li>
            ))}
          </ul>
          {!showAll && open.length > list.length && <button type="button" className="cb-more" onClick={() => setShowAll(true)}>Show more dates</button>}
        </>
      )}

      <style>{`
        .cb{margin-top:28px;text-align:left;}
        .cb-h{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--dark);margin:26px 0 10px;display:flex;justify-content:space-between;align-items:baseline;gap:10px;}
        .cb-h span{font-size:12px;letter-spacing:0;text-transform:none;font-weight:600;color:var(--pink);}
        .cb-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;}
        .cb-row{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;border:1px solid var(--border);padding:12px 14px;}
        .cb-row--booked{border-color:var(--dark);border-left:4px solid var(--pink);}
        .cb-t{font-size:15px;font-weight:600;color:var(--dark);}
        .cb-s{font-size:12px;color:var(--mid);margin-top:2px;}
        .cb-s a{color:var(--pink);}
        .cb-btn{flex-shrink:0;min-height:44px;min-width:84px;padding:0 16px;background:var(--pink);color:#fff;border:none;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;cursor:pointer;}
        .cb-btn:disabled{opacity:.6;cursor:wait;}
        .cb-btn--ghost{background:none;color:var(--dark);border:1px solid var(--border);}
        .cb-tag{font-size:12px;color:var(--mid);white-space:nowrap;}
        .cb-empty{font-size:14px;color:var(--mid);background:var(--card);padding:14px;}
        .cb-more{margin-top:10px;background:none;border:none;color:var(--pink);font-family:inherit;font-size:13px;cursor:pointer;padding:10px 0;}
        .cb-msg{font-size:14px;padding:12px 14px;background:#FFE9F2;color:#8A0F47;margin-bottom:8px;}
        .cb-msg.is-ok{background:#EAF7EE;color:#1E5B33;}
      `}</style>
    </div>
  )
}
