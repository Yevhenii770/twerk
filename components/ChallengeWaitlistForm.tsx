'use client'

import { useActionState } from 'react'
import { joinChallengeWaitlist } from '@/app/actions/challenge'
import { track } from '@/lib/analytics'

/** Before sign-ups open: "Remind me" — we email everyone on the list the morning sign-ups open. */
export default function ChallengeWaitlistForm({ opensLabel, dark = false }: { opensLabel: string; dark?: boolean }) {
  const [state, action, pending] = useActionState(async (prev: unknown, fd: FormData) => {
    const r = await joinChallengeWaitlist(prev, fd)
    if (r.success) track('generate_lead', { form: 'challenge_waitlist' })
    return r
  }, null)

  if (state?.success) {
    return <p className={`cwf-ok${dark ? ' cwf--dark' : ''}`}>You’re on the list! We’ll email you on {opensLabel}, the morning sign-ups open. ✨<style>{css}</style></p>
  }
  return (
    <form action={action} className={`cwf${dark ? ' cwf--dark' : ''}`}>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="cwf-hp" aria-hidden="true" />
      <input type="text" name="name" placeholder="First name" autoComplete="given-name" maxLength={80} />
      <input type="email" name="email" placeholder="Email" autoComplete="email" required maxLength={120} />
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Remind me'}</button>
      {state && !state.success && <p className="cwf-err">{state.error}</p>}
      <style>{css}</style>
    </form>
  )
}

const css = `
  .cwf{display:flex;flex-wrap:wrap;gap:8px;width:100%;max-width:460px;margin:0 auto;}
  .cwf input{flex:1 1 140px;min-width:0;padding:15px 14px;border:1px solid var(--border);background:#fff;font-family:inherit;font-size:16px;color:var(--dark);}
  .cwf button{flex:1 1 100%;background:var(--pink);color:#fff;border:none;padding:17px;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;cursor:pointer;}
  .cwf--dark input{background:rgba(255,255,255,.95);border-color:transparent;}
  .cwf-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;}
  .cwf-err{width:100%;font-size:12px;color:#FF7BB5;}
  .cwf-ok{font-size:14px;font-weight:600;color:var(--dark);background:var(--card);padding:16px;max-width:460px;margin:0 auto;text-align:center;}
  .cwf-ok.cwf--dark{background:rgba(255,255,255,.12);color:#fff;}
`
