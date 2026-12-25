import Link from 'next/link'
import Image from 'next/image'
import { CHALLENGE, fmtShort, type ChallengePhase } from '@/lib/challenge'

/**
 * Campaign banner in Iryna's design (Dec 2026 mockup): striped panel with the poster on the left,
 * "Your dance era is calling." on the right. Used on the home page and the challenge page.
 */
export default function ChallengeBanner({ phase, href = '/new-year-challenge', button }: { phase: ChallengePhase; href?: string; button?: string }) {
  if (phase === 'closed') return null
  const label = button ?? (phase === 'open' ? 'Join the Challenge' : `Sign-ups open ${fmtShort(CHALLENGE.salesOpen)}`)
  return (
    <div className="chb">
      <div className="chb-art">
        <div className="chb-frame">
          <Image src="/challenge/poster.jpg" alt="12 Class Dance Challenge poster: Twerk and High Heels in Portland, OR" width={1206} height={1507} quality={85} sizes="(max-width: 720px) 240px, 300px" />
        </div>
      </div>
      <div className="chb-text">
        <p className="chb-brand">bounce lab</p>
        <p className="chb-title">Your dance era is calling.</p>
        <p className="chb-sub">12 classes. 2 styles. 1 pass.</p>
        <p className="chb-styles">Twerk, High Heels or both</p>
        <p className="chb-price"><b>${CHALLENGE.price}</b><span>Only {CHALLENGE.totalPasses} passes</span></p>
        <Link href={href} className="chb-btn">{label}</Link>
      </div>
    </div>
  )
}
