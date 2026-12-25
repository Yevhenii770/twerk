'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { adminTransferChallenge } from '@/app/actions/challenge'

type Pass = {
  passId: number; name: string; email: string | null; phone: string | null; status: string
  total: number; done: number; booked: number; left: number; next: string | null; validUntil: string | null; note: string | null
}
type Waiter = { id: number; name: string | null; email: string | null; createdAt: Date }

const short = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** Admin: 12-Class Challenge — spots left, participants with progress, "Remind me" list, transfer. */
export default function ChallengePanel({ passes, waitlist, left, cap }: { passes: Pass[]; waitlist: Waiter[]; left: number; cap: number }) {
  return (
    <div style={{ marginBottom: 32 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={box}>
          <p style={{ fontSize: 12, color: '#666' }}>Passes (all classes)</p>
          <p style={{ fontSize: 22, fontWeight: 800 }}>{cap - left} <span style={{ fontSize: 13, fontWeight: 400, color: '#666' }}>sold · {left} left of {cap}</span></p>
        </div>
        <div style={box}>
          <p style={{ fontSize: 12, color: '#666' }}>“Remind me” list</p>
          <p style={{ fontSize: 22, fontWeight: 800 }}>{waitlist.length}</p>
        </div>
      </div>

      {passes.length === 0
        ? <p style={{ color: '#666', fontSize: 14, marginBottom: 16 }}>No challenge passes sold yet.</p>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {passes.map(p => <PassRow key={p.passId} p={p} />)}
          </div>
        )}

      {waitlist.length > 0 && (
        <details style={{ fontSize: 13 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>“Remind me” emails ({waitlist.length})</summary>
          <ul style={{ marginTop: 8, lineHeight: 1.8 }}>
            {waitlist.map(w => <li key={w.id}>{w.name ? `${w.name} · ` : ''}{w.email}</li>)}
          </ul>
        </details>
      )}
    </div>
  )
}

function PassRow({ p }: { p: Pass }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '' })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  return (
    <div style={{ ...box, width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <p style={{ fontWeight: 700 }}>{p.name}{p.status !== 'paid' && <span style={{ fontWeight: 400, color: '#B5005B' }}> · {p.status}</span>}</p>
          <p style={{ fontSize: 12, color: '#666' }}>{p.phone} · {p.email}</p>
          {p.note && <p style={{ fontSize: 12, color: '#B5005B' }}>{p.note}</p>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontWeight: 700 }}>{p.done} done · {p.booked} booked · {p.left} left</p>
          <p style={{ fontSize: 12, color: '#666' }}>{p.next ? `next ${p.next}` : 'nothing booked'}{p.validUntil ? ` · valid until ${short(p.validUntil)}` : ''}</p>
        </div>
      </div>
      {p.status === 'paid' && (p.left > 0 || p.booked > 0) && !open && <button type="button" onClick={() => setOpen(true)} style={linkBtn}>Pass to a friend…</button>}
      {open && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 6, marginTop: 10 }}>
          <input placeholder="First name" value={f.firstName} onChange={set('firstName')} style={input} />
          <input placeholder="Last name" value={f.lastName} onChange={set('lastName')} style={input} />
          <input placeholder="Email" value={f.email} onChange={set('email')} style={input} />
          <input placeholder="Phone" value={f.phone} onChange={set('phone')} style={input} />
          <button type="button" disabled={pending} style={{ ...input, background: '#111', color: '#fff', cursor: 'pointer' }}
            onClick={() => start(async () => {
              const r = await adminTransferChallenge(p.passId, f)
              setMsg(r.success ? `Passed ${r.left} classes. Friend emailed.` : r.error)
              if (r.success) { setOpen(false); router.refresh() }
            })}>
            {pending ? 'Moving…' : 'Move remaining classes'}
          </button>
        </div>
      )}
      {msg && <p style={{ fontSize: 12, marginTop: 6 }}>{msg}</p>}
    </div>
  )
}

const box: React.CSSProperties = { border: '1px solid #E5E5E5', background: '#fff', padding: '12px 16px' }
const input: React.CSSProperties = { border: '1px solid #DDD', padding: '8px 10px', fontSize: 14 }
const linkBtn: React.CSSProperties = { background: 'none', border: 'none', padding: '8px 0 0', fontSize: 12, color: '#B5005B', cursor: 'pointer', textDecoration: 'underline' }
