import { and, eq, gte, isNotNull, ne } from 'drizzle-orm'
import { db } from '@/db'
import { bookings } from '@/db/schema'
import { sourceChannel } from '@/lib/attribution'

/** Admin: paid purchases in the last N days, by tracked source and by "How did you hear about us?".
 *  One purchase = one payment (a Monthly Pass or challenge counts once, not per class). */
export default async function SourcesPanel({ days = 30 }: { days?: number }) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  const rows = await db
    .select({ paymentId: bookings.paymentId, source: bookings.source, heardFrom: bookings.heardFrom, price: bookings.price, type: bookings.bookingType })
    .from(bookings)
    .where(and(eq(bookings.status, 'paid'), isNotNull(bookings.paymentId), gte(bookings.createdAt, since), ne(bookings.bookingType, 'challenge')))

  const seen = new Map<number, { source: string | null; heard: string | null }>()
  for (const r of rows) if (r.paymentId && !seen.has(r.paymentId)) seen.set(r.paymentId, { source: r.source, heard: r.heardFrom })
  const purchases = [...seen.values()]
  const tally = (key: (p: { source: string | null; heard: string | null }) => string) => {
    const m = new Map<string, number>()
    for (const p of purchases) m.set(key(p), (m.get(key(p)) ?? 0) + 1)
    return [...m].sort((a, b) => b[1] - a[1])
  }
  const bySource = tally(p => sourceChannel(p.source))
  const byHeard = tally(p => p.heard?.replace(/^Other: .*/, 'Other') || 'Not answered')

  const box: React.CSSProperties = { flex: '1 1 280px', border: '1px solid #DDD', padding: 16, background: '#FAFAFA' }
  const list = (items: [string, number][]) => items.length === 0
    ? <p style={{ fontSize: 12, color: '#888', margin: 0 }}>No purchases yet.</p>
    : <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}><tbody>
        {items.map(([k, n]) => <tr key={k}><td style={{ padding: '4px 0' }}>{k}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{n}</td></tr>)}
      </tbody></table>

  return (
    <div style={{ marginBottom: 32 }}>
      <h2 style={{ fontSize: 14, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
        Where bookings came from · last {days} days
      </h2>
      <p style={{ fontSize: 12, color: '#666', marginBottom: 12 }}>{purchases.length} paid purchase{purchases.length === 1 ? '' : 's'} (a pass counts once). Tracked link on the left, what the student answered on the right.</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div style={box}><p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#AD1457', marginBottom: 8 }}>Tracked link</p>{list(bySource)}</div>
        <div style={box}><p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#AD1457', marginBottom: 8 }}>“How did you hear about us?”</p>{list(byHeard)}</div>
      </div>
    </div>
  )
}
