'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { transferOwnChallenge } from '@/app/actions/challenge'

/** "Can't continue? Pass it to a friend" — on the student's private challenge page. */
export default function ChallengeTransferForm({ token, remaining }: { token: string; remaining: number }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '' })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  if (done) return <p className="ctf-done">{done}</p>
  if (!open) {
    return (
      <button type="button" className="ctf-open" onClick={() => setOpen(true)}>
        Can’t continue? Pass your {remaining} remaining class{remaining === 1 ? '' : 'es'} to a friend →
        <style>{css}</style>
      </button>
    )
  }

  const submit = () => {
    setError(null)
    start(async () => {
      const r = await transferOwnChallenge(token, f)
      if (!r.success) { setError(r.error); return }
      setDone(`Done! ${f.firstName} got an email with the ${r.left} class${r.left === 1 ? '' : 'es'} and a personal link.`)
      router.refresh()
    })
  }

  return (
    <div className="ctf">
      <p className="ctf-title">Pass it to a friend</p>
      <p className="ctf-sub">Your {remaining} upcoming class{remaining === 1 ? '' : 'es'} will move to your friend’s name, and your friend gets an email with all the dates. Classes you’ve already done stay yours.</p>
      <div className="ctf-row">
        <input placeholder="Friend’s first name" value={f.firstName} onChange={set('firstName')} />
        <input placeholder="Last name" value={f.lastName} onChange={set('lastName')} />
      </div>
      <input type="email" placeholder="Friend’s email" value={f.email} onChange={set('email')} />
      <input type="tel" placeholder="Friend’s phone" value={f.phone} onChange={set('phone')} />
      {error && <p className="ctf-err">{error}</p>}
      <div className="ctf-row">
        <button type="button" className="ctf-go" disabled={pending} onClick={submit}>{pending ? 'Passing…' : 'Pass my classes'}</button>
        <button type="button" className="ctf-cancel" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <style>{css}</style>
    </div>
  )
}

const css = `
  .ctf-open{background:none;border:1px dashed var(--border);width:100%;padding:14px 16px;font-family:inherit;font-size:13px;color:var(--mid);cursor:pointer;text-align:left;}
  .ctf-open:hover{border-color:var(--pink);color:var(--dark);}
  .ctf{border:1px solid var(--border);background:#fff;padding:18px;display:flex;flex-direction:column;gap:10px;text-align:left;}
  .ctf-title{font-weight:700;font-size:14px;color:var(--dark);}
  .ctf-sub{font-size:12px;color:var(--mid);line-height:1.5;}
  .ctf input{width:100%;padding:12px 14px;border:1px solid var(--border);font-family:inherit;font-size:16px;box-sizing:border-box;}
  .ctf-row{display:flex;gap:8px;}
  .ctf-go{flex:1;background:var(--pink);color:#fff;border:none;padding:14px;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;}
  .ctf-cancel{background:none;border:1px solid var(--border);padding:14px 18px;font-family:inherit;font-size:12px;cursor:pointer;}
  .ctf-err{font-size:12px;color:var(--pink);}
  .ctf-done{font-size:14px;color:var(--dark);background:var(--card);padding:14px;}
`
