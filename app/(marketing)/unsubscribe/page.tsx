import type { Metadata } from 'next'
import { validUnsubscribe } from '@/lib/unsubscribe'
import { STUDIO_PHONE } from '@/lib/studio'
import { unsubscribeEmail } from '@/app/actions/unsubscribe'

export const metadata: Metadata = { title: 'Unsubscribe | bounce lab', robots: { index: false, follow: false } }

/** Two steps on purpose: mail scanners open links, so only the button press unsubscribes. */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ e?: string; t?: string; done?: string }> }) {
  const { e = '', t = '', done } = await searchParams
  const ok = e && t && validUnsubscribe(e, t)
  return (
    <section style={{ paddingTop: 120, minHeight: '70vh' }}>
      <div style={{ maxWidth: 480, margin: '0 auto', padding: '0 24px 80px', textAlign: 'center' }}>
        <h1 className="mk-section-title">{done ? 'You’re unsubscribed' : 'Unsubscribe'}</h1>
        {done ? (
          <p className="mk-section-body" style={{ marginTop: 12 }}>We won’t send you news and offers anymore. You’ll still get emails about classes you book.</p>
        ) : ok ? (
          <form action={unsubscribeEmail} style={{ marginTop: 20 }}>
            <p className="mk-section-body">Stop news and offers from bounce lab to <b>{e}</b>?</p>
            <input type="hidden" name="e" value={e} />
            <input type="hidden" name="t" value={t} />
            <button className="btn-price" style={{ marginTop: 20, border: 'none', cursor: 'pointer' }}>Unsubscribe</button>
          </form>
        ) : (
          <p className="mk-section-body" style={{ marginTop: 12 }}>This link doesn’t look right. Text us at {STUDIO_PHONE} and we’ll take you off the list.</p>
        )}
      </div>
    </section>
  )
}
