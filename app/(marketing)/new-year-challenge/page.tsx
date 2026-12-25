import Link from 'next/link'
import type { Metadata } from 'next'
import HeroVideo from '@/components/HeroVideo'
import ClassGallery, { type GalleryItem } from '@/components/ClassGallery'
import ChallengeStickyBar from '@/components/ChallengeStickyBar'
import ChallengeWaitlistForm from '@/components/ChallengeWaitlistForm'
import ChallengeBanner from '@/components/ChallengeBanner'
import { CLASS_IDS, CLASS_STATIC, ID_TO_SLUG, MONTHLY_PASS_SESSION_COUNT, formatSlot, startingPrices } from '@/lib/classes'
import { getSchedule, getClassSettings } from '@/lib/dal'
import { getGoogleReviews } from '@/lib/reviews'
import { getUpcomingSessions } from '@/lib/sessions'
import { classAddress, STUDIO_PHONE } from '@/lib/studio'
import { faqSchema, type Faq } from '@/lib/seoContent'
import { studioTodayIso } from '@/lib/studioTime'
import { getChallengeSpotsLeft } from '@/lib/challengeData'
import {
  CHALLENGE, CHALLENGE_REFUND_LINE, CHALLENGE_REFUND_MINUTES, challengeCompare, challengePerClass, challengePhase, CHALLENGE_CANCEL_HOURS, fmtShort, spotsLabel,
} from '@/lib/challenge'

const PAGE_URL = 'https://bounce-lab.com/new-year-challenge'

export const metadata: Metadata = {
  title: 'New Year 12-Class Dance Challenge — Twerk, High Heels or Both | Portland',
  description: `12 classes, 12 weeks, one promise to yourself. Twerk, High Heels or both, for beginners in Portland: you pick the dates. $${CHALLENGE.price} ($${challengePerClass()} a class). Only ${CHALLENGE.totalPasses} passes available.`,
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: 'New Year. New Moves. New You. 12-Class Dance Challenge at bounce lab',
    description: `12 classes, 12 weeks, one promise to yourself. Twerk, High Heels or both, in Portland. $${CHALLENGE.price}. Only ${CHALLENGE.totalPasses} passes available.`,
    url: PAGE_URL,
  },
}

// Real clips/photos from our classes (same set as the Twerk class page).
const INSIDE: GalleryItem[] = [
  { type: 'video', src: '/studio/class-1076.mp4', poster: '/studio/class-1076-poster.jpg', alt: 'Twerk class dancing together in front of the mirror' },
  { type: 'photo', src: '/studio/class-0984.jpg', alt: 'Instructor Iryna showing a move to the class' },
  { type: 'video', src: '/studio/class-1075.mp4', poster: '/studio/class-1075-poster.jpg', alt: 'Students practicing together' },
  { type: 'photo', src: '/studio/class-1088.jpg', alt: 'Beginner dance class in Portland' },
]

export default async function NewYearChallengePage() {
  const today = studioTodayIso()
  const phase = challengePhase(today)
  const [schedule, settings, reviewsData, left, sessions] = await Promise.all([
    getSchedule(), getClassSettings(), getGoogleReviews(), getChallengeSpotsLeft(), getUpcomingSessions(),
  ])
  // First class of each style the challenge can be used for (live sessions, after the holiday break).
  const firstOf = (id: string) => sessions.filter(x => x.classType === id && x.date >= CHALLENGE.starts).sort((a, b) => a.date.localeCompare(b.date))[0]
  const prices = startingPrices(settings)
  const cmp = challengeCompare(prices.dropin, prices.monthly, MONTHLY_PASS_SESSION_COUNT)
  const perClass = challengePerClass()
  const closeLabel = fmtShort(CHALLENGE.salesClose)
  const openLabel = fmtShort(CHALLENGE.salesOpen)
  const startLabel = fmtShort(CHALLENGE.starts)
  const { reviews, rating, totalCount } = reviewsData
  const dayOf = (id: string) => { const s = schedule.find(x => x.classType === id); return s ? formatSlot(s).split(',')[0] : '' }
  const cta = phase === 'open' ? 'Join the Challenge' : 'Book a Class'
  const ctaHref = phase === 'closed' ? '/book' : '#join'

  const faqs: Faq[] = [
    { q: 'I’ve never danced. Is this for me?', a: 'Yes. Most women in our classes started with zero experience. Every move is broken down step by step, and nobody is judging. You just need to show up.' },
    { q: 'How do I pick my classes?', a: `After paying you get your own challenge page (the link is also in your email). Book any upcoming class: only Twerk, only High Heels, or both. Come once a week, twice a week, or whatever fits your schedule: it’s 12 classes, and when you use them is up to you.` },
    { q: 'What if I can’t make a class?', a: `Life happens. Cancel up to ${CHALLENGE_CANCEL_HOURS} hours before on your challenge page and the class goes back to your balance. Something came up last minute? Text us at ${STUDIO_PHONE}. You have ${CHALLENGE.validWeeks} weeks from your first class to use all ${CHALLENGE.classes}, so a sick day or a trip won’t cost you a class.` },
    { q: 'What if I change my mind?', a: `No stress: you can cancel for a full refund within ${CHALLENGE_REFUND_MINUTES} minutes of buying, in one click from your challenge page (the link is in your confirmation email). The refund goes straight back to your card.` },
    { q: 'What if I can’t continue later?', a: 'After the first 30 minutes the challenge is non-refundable, but your classes don’t go to waste: pass your remaining classes to a friend in one click from your challenge page.' },
    { q: 'When can I sign up?', a: `Sign-ups are open ${openLabel} – ${closeLabel}. Classes start ${startLabel}. Your ${CHALLENGE.validWeeks} weeks start from your first class.` },
    { q: 'Do I need heels for High Heels?', a: 'No. Heels are optional. You’re welcome to train in socks or flats while you build confidence.' },
    { q: 'Where are the classes?', a: CLASS_IDS.map(id => `${CLASS_STATIC[id].label}: ${classAddress(id, settings)}`).join(' · ') + '.' },
  ]

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(faqs)) }} />

      {/* ═══ HERO ═══ */}
      <section className="nyc-hero">
        <div className="mk-hero-video"><HeroVideo /></div>
        <div className="nyc-hero-overlay" />
        <div className="nyc-hero-content">
          <p className="nyc-kicker">{CHALLENGE.name}</p>
          <h1 className="nyc-title">New Year.<br />{' '}New Moves.<br />{' '}<em>New You.</em></h1>
          <p className="nyc-sub">12 classes. 12 weeks. One promise to yourself.</p>
          <div className="nyc-price">
            <span className="nyc-price-num">${CHALLENGE.price}</span>
            <span className="nyc-price-meta">
              ${perClass} a class
              {cmp.saveVsMonthly != null && cmp.saveVsMonthly > 0 && <><br /><b>Save ${cmp.saveVsMonthly}</b> vs Monthly Pass</>}
            </span>
          </div>
          {phase === 'before' ? (
            <div id="remind" className="nyc-remind">
              <span id="signup" className="nyc-anchor nyc-anchor--remind" aria-hidden="true" />
              <p className="nyc-remind-t">Sign-ups open {openLabel}. Only {CHALLENGE.totalPasses} passes available. Get a reminder:</p>
              <ChallengeWaitlistForm opensLabel={openLabel} dark />
            </div>
          ) : (
            <a href={ctaHref} className="btn-hero-primary nyc-hero-btn">{cta}</a>
          )}
          <p className="nyc-hero-note">
            {phase === 'closed'
              ? 'Sign-ups for the challenge are closed. You can still join any class with a drop-in or a Monthly Pass.'
              : <>Twerk, High Heels or both · Starts {startLabel} · {phase === 'open' ? `Sign-ups close ${closeLabel}` : `Sign-ups ${openLabel} – ${closeLabel}`}</>}
          </p>
          {phase === 'open' && <p className="nyc-hero-refund">✓ Changed your mind? Full refund within {CHALLENGE_REFUND_MINUTES} minutes</p>}
          {rating > 0 && <p className="mk-trust mk-trust--dark">★ {rating.toFixed(1)} on Google ({totalCount} reviews) · No dance experience needed</p>}
        </div>
      </section>

      {/* ═══ IRYNA'S NOTE (her words, from the campaign brief) ═══ */}
      <section className="nyc-note fade-in">
        <div className="nyc-note-photo"><img src="/photo-1.jpg" alt="Iryna Pytska, founder of bounce lab" loading="lazy" /></div>
        <div className="nyc-note-text">
          <p className="mk-eyebrow">From Iryna</p>
          <p className="nyc-note-q">How many times have you told yourself you wanted to start dancing, move your body more, or try something new?</p>
          <p className="mk-section-body">Let’s make it happen this year. Sometimes all we need is a little commitment to actually stick to our goals. You don’t need any dance experience. You just need to show up, have fun, and enjoy the process. 🤍</p>
          <p className="nyc-note-sign">Iryna Pytska · founder &amp; instructor</p>
        </div>
      </section>

      {/* ═══ HOW IT WORKS ═══ */}
      <section className="nyc-how fade-in">
        <p className="mk-eyebrow">How it works</p>
        <h2 className="mk-section-title">Three simple steps</h2>
        <ol className="nyc-steps">
          <li>
            <span className="nyc-step-n">1</span>
            <p className="nyc-step-t">Get your 12 classes</p>
            <p className="nyc-step-d">Twerk, High Heels or both, your choice: {CLASS_IDS.map(id => `${CLASS_STATIC[id].label} on ${dayOf(id)}s`).join(', ')}.</p>
          </li>
          <li>
            <span className="nyc-step-n">2</span>
            <p className="nyc-step-t">Book the classes you want</p>
            <p className="nyc-step-d">Once a week or twice a week, one style or both. You choose the dates on your own challenge page.</p>
          </li>
          <li>
            <span className="nyc-step-n">3</span>
            <p className="nyc-step-t">Show up for yourself</p>
            <p className="nyc-step-d">Your page tracks every class you’ve done. Can’t make it? Cancel up to {CHALLENGE_CANCEL_HOURS} hours before and the class goes back to your balance. {CHALLENGE.validWeeks} weeks to finish all {CHALLENGE.classes}.</p>
          </li>
        </ol>
      </section>

      {/* ═══ INSIDE THE CLASS ═══ */}
      <section className="cls-inside fade-in">
        <div className="cls-inside-head">
          <div>
            <p className="mk-eyebrow">Inside a real class</p>
            <h2 className="mk-section-title" style={{ margin: 0 }}>This could be you</h2>
          </div>
        </div>
        <ClassGallery items={INSIDE} />
      </section>

      {/* ═══ CAMPAIGN BANNER (Iryna's poster) ═══ */}
      <section className="fade-in" style={{ padding: '24px 0 8px' }}>
        <ChallengeBanner phase={phase} href={phase === 'open' ? '#join' : '#remind'} button={phase === 'open' ? 'Join the Challenge' : `Remind me on ${openLabel}`} />
      </section>

      {/* ═══ PRICE ═══ */}
      <section className="nyc-pricing fade-in">
        <div className="nyc-pricing-card">
          <p className="mk-eyebrow" style={{ textAlign: 'center' }}>One price, everything included</p>
          <div className="nyc-pricing-top">
            <span className="nyc-pricing-num">${CHALLENGE.price}</span>
            <span className="nyc-pricing-per">${perClass} a class</span>
          </div>
          <ul className="nyc-incl">
            <li>{CHALLENGE.classes} classes, once or twice a week</li>
            <li>Your spot saved every week</li>
            <li>Your progress tracked on your own page</li>
            <li>{CHALLENGE.validWeeks} weeks to use them: room for a sick day or a trip</li>
            <li>Changed your mind? Full refund within {CHALLENGE_REFUND_MINUTES} minutes</li>
            <li>Can’t continue later? Pass it on to a friend</li>
            <li>Mix Twerk and High Heels as you like</li>
            <li>Beginner-friendly, no experience needed</li>
          </ul>
          <div className="nyc-cmp">
            <p className="nyc-cmp-title">The same {CHALLENGE.classes} classes</p>
            <div className="nyc-cmp-row"><span>Drop-in, {CHALLENGE.classes} × ${prices.dropin}</span><span>${cmp.viaDropin}</span></div>
            {cmp.viaMonthly != null && <div className="nyc-cmp-row"><span>{CHALLENGE.classes / MONTHLY_PASS_SESSION_COUNT} Monthly Passes</span><span>${cmp.viaMonthly}</span></div>}
            <div className="nyc-cmp-row nyc-cmp-row--win"><span>{CHALLENGE.name}</span><span>${CHALLENGE.price}</span></div>
          </div>
          {phase === 'before'
            ? <a href="#remind" className="btn-price" style={{ marginTop: 28 }}>Remind me on {openLabel}</a>
            : <a href={ctaHref} className="btn-price" style={{ marginTop: 28 }}>{cta}</a>}
          {phase !== 'closed' && <p className="nyc-deadline">Only {CHALLENGE.totalPasses} passes · sign-ups {openLabel} – {closeLabel}</p>}
          <p className="nyc-fine">{CHALLENGE_REFUND_LINE}</p>
        </div>
      </section>

      {/* ═══ JOIN (only while sign-ups are open) ═══
          Compact on purpose: "Join the Challenge" jumps here, and the button must be on that screen. */}
      {phase === 'open' && (
        <section className="nyc-join" id="join">
          <span id="signup" className="nyc-anchor nyc-anchor--join" aria-hidden="true" />
          <div className="nyc-join-head">
            <h2 className="mk-section-title">Get your 12 classes</h2>
            <p className="nyc-join-spots">{spotsLabel(left)}</p>
          </div>
          <div className="nyc-join-grid">
            <div className="nyc-join-card nyc-join-card--both">
              <div className="nyc-join-top">
                <p className="nyc-join-name">{CHALLENGE.name}</p>
              </div>
              <p className="nyc-join-meta"><b style={{ color: 'var(--dark)', fontSize: 18 }}>${CHALLENGE.price}</b> · ${perClass} a class · Twerk, High Heels or both</p>
              <p className="nyc-join-meta">You pick the dates: once or twice a week · {CHALLENGE.validWeeks} weeks from your first class</p>
              <p className="nyc-join-safe"><span>✓ Full refund within {CHALLENGE_REFUND_MINUTES} min if you change your mind</span><span>✓ Can’t continue? Pass it to a friend</span></p>
              {left > 0
                ? <Link href="/book?plan=challenge&from=challenge-page" className="btn-price nyc-join-btn">Join the Challenge · ${CHALLENGE.price}</Link>
                : <span className="btn-price nyc-join-btn nyc-join-btn--off">Sold out</span>}
            </div>
            {CLASS_IDS.map(id => {
              const sc = schedule.find(x => x.classType === id)
              return (
                <div key={id} className="nyc-join-card">
                  <div className="nyc-join-top">
                    <p className="nyc-join-name">{CLASS_STATIC[id].label}</p>
                    <Link href={`/classes/${ID_TO_SLUG[id]}`} className="nyc-join-more">About the class →</Link>
                  </div>
                  {sc && <p className="nyc-join-meta">Every {formatSlot(sc)}{firstOf(id) ? ` · from ${fmtShort(firstOf(id)!.date)}` : ''}</p>}
                  <p className="nyc-join-addr">📍 {classAddress(id, settings)}</p>
                  <p className="nyc-join-meta">Included in your 12 classes</p>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ═══ REVIEWS ═══ */}
      {reviews.length > 0 && (
        <section className="mk-reviews fade-in">
          <div className="mk-reviews-header">
            <div>
              <p className="mk-eyebrow">What our students say</p>
              <h2 className="mk-section-title">They showed up</h2>
            </div>
            <span className="mk-schedule-note">★ {rating} · {totalCount} reviews on Google</span>
          </div>
          <div className="mk-reviews-grid">
            {reviews.slice(0, 3).map((r, i) => (
              <a key={i} href={r.googleMapsUri} target="_blank" rel="noopener" className="mk-review-card">
                <div className="mk-review-stars" style={{ color: 'var(--pink)' }}>{'★'.repeat(r.rating)}</div>
                <p className="mk-review-text">{r.text.length > 200 ? r.text.slice(0, 200) + '…' : r.text}</p>
                <div className="mk-review-author"><div><p className="mk-review-name">{r.authorName}</p><p className="mk-review-time">{r.relativeTime}</p></div></div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* ═══ FAQ ═══ */}
      <section className="mk-faq fade-in">
        <div className="mk-faq-head"><div><p className="mk-eyebrow">Questions</p><h2 className="mk-section-title">Good to know</h2></div></div>
        <div className="faq-list">
          {faqs.map(({ q, a }) => (
            <details key={q} className="faq-item">
              <summary>{q}</summary>
              <p className="faq-answer">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ═══ FINAL CTA ═══ */}
      <section className="mk-cta">
        <p className="mk-cta-pre">Make 2027 the year you dance</p>
        <h2 className="mk-cta-title">12 classes. 12 weeks.<br />One promise to yourself.</h2>
        {phase === 'before' ? (
          <>
            <p className="mk-cta-sub">Sign-ups open {openLabel}. Get a reminder so you don’t miss one of the {CHALLENGE.totalPasses} passes.</p>
            <ChallengeWaitlistForm opensLabel={openLabel} dark />
          </>
        ) : (
          <>
            <p className="mk-cta-sub">{phase === 'open' ? `$${CHALLENGE.price} for the whole challenge. Sign-ups close ${closeLabel}.` : 'Sign-ups for the challenge are closed. You can still join any class.'}</p>
            <a href={ctaHref} className="btn-cta">{cta}</a>
          </>
        )}
      </section>

      {phase !== 'closed' && (
        <ChallengeStickyBar
          href={phase === 'open' ? '#join' : '#remind'}
          button={phase === 'open' ? 'Join' : 'Remind me'}
          text={<><b>${CHALLENGE.price}</b> · {CHALLENGE.classes} classes · {phase === 'open' ? `closes ${closeLabel}` : `opens ${openLabel}`}</>}
        />
      )}
    </>
  )
}
