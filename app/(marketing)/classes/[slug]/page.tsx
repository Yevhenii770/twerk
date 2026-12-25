import { preload } from 'react-dom'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { CLASS_STATIC, DAY_NAMES, SLUG_TO_ID, ID_TO_SLUG, classPrices, formatSlot, type ClassId } from '@/lib/classes'
import { CLASS_SEO, faqSchema } from '@/lib/seoContent'
import { getSchedule, getClassSettings } from '@/lib/dal'
import { getGoogleReviews } from '@/lib/reviews'
import TrackedLink from '@/components/TrackedLink'
import TrackPageView from '@/components/TrackPageView'
import ScheduleInterestForm from '@/components/ScheduleInterestForm'
import InstagramLink from '@/components/InstagramLink'
import ClassGallery, { type GalleryItem } from '@/components/ClassGallery'
import { GUIDES } from '@/lib/guides'
import { MAIN_POSTAL_ADDRESS, classAddress, directionsUrl } from '@/lib/studio'
import { getUpcomingClosures, closureNotice } from '@/lib/closures'
import { getNextBookable, whenLabel, fmtClock, TRUST_LINE } from '@/lib/nextSessions'
import { CHALLENGE, challengePhase, fmtShort } from '@/lib/challenge'
import { studioTodayIso } from '@/lib/studioTime'

// Contextual CTA verb per class — copy only, price/day/time always pulled from live data.
const CTA_VERB: Record<ClassId, string> = {
  twerk: 'Reserve',
  highheels: 'Try',
}

const CLASS_KEYWORDS: Record<ClassId, string[]> = {
  twerk: ['twerk'],
  highheels: ['heel'],
}

// Real photos/clips from our classes (owner's own, Dec 2026). Only Twerk has them so far.
const INSIDE: Partial<Record<ClassId, GalleryItem[]>> = {
  twerk: [
    { type: 'video', src: '/studio/class-1076.mp4', poster: '/studio/class-1076-poster.jpg', alt: 'Twerk class dancing together in front of the mirror' },
    { type: 'photo', src: '/studio/class-0984.jpg', alt: 'Instructor Iryna showing a twerk move to the class' },
    { type: 'video', src: '/studio/class-1075.mp4', poster: '/studio/class-1075-poster.jpg', alt: 'Students practicing the twerk stance' },
    { type: 'photo', src: '/studio/class-1088.jpg', alt: 'Beginner twerk class in Portland' },
  ],
  // Owner's own clips/photos from our High Heels classes (Dec 2026).
  highheels: [
    { type: 'video', src: '/studio/heels-1559.mp4', poster: '/studio/heels-1559-poster.jpg', alt: 'High Heels class dancing a routine together in heels' },
    { type: 'photo', src: '/studio/heels-2100.jpg', alt: 'Dancer in heels practicing a pose in front of the mirror' },
    { type: 'video', src: '/studio/heels-0033.mp4', poster: '/studio/heels-0033-poster.jpg', alt: 'Students learning high heels choreography' },
    { type: 'photo', src: '/studio/heels-2099.jpg', alt: 'Two dancers stretching in heels in the studio' },
    { type: 'photo', src: '/studio/heels-2101.jpg', alt: 'Heels floor work under studio lights' },
  ],
}

// Concrete "what happens" list under the About text (the About text itself is Iryna's, edited in admin).
// Facts match the beginner guides; no times or group sizes here.
const FIRST_CLASS: Partial<Record<ClassId, { steps: string[]; bring: string; guide: string }>> = {
  twerk: {
    steps: [
      'Arrive 5–10 minutes early and tell Iryna it’s your first class.',
      'Warm-up for hips, knees, lower back and glutes.',
      'Technique: hip isolations, pelvic tilts and the basic bounce, broken down slowly.',
      'A short combo to music, so you leave with something you can actually dance.',
      'Cool-down and stretch.',
    ],
    bring: 'shorts or leggings, sneakers, water. Knee pads are optional.',
    guide: '/guides/what-to-wear-to-twerk-class',
  },
}

type Props = { params: Promise<{ slug: string }> }

// Titles target the queries Search Console shows for each page ("twerk dance classes",
// "heels dance class", "heels class portland"); the layout template appends " | bounce lab".
const META: Record<string, { title: string; lead: string; keywords: string }> = {
  twerk: {
    title: 'Twerk Classes in Portland, OR — Beginner Twerk Dance Class',
    lead: 'Beginner-friendly twerk dance classes in Portland, OR',
    keywords: 'twerk dance classes Portland, twerk classes near me, twerk class Portland Oregon, beginner twerk class, twerk lessons Portland',
  },
  'high-heels': {
    title: 'High Heels Dance Classes in Portland, OR — Beginner Heels Class',
    lead: 'Beginner-friendly high heels dance classes in Portland, OR',
    keywords: 'heels dance class Portland, high heels dance classes, heels class near me, beginner heels class, dance in heels class Portland',
  },
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const m = META[slug]
  const classId = SLUG_TO_ID[slug]
  if (!m || !classId) return {}
  const [schedule, classSettings] = await Promise.all([getSchedule(), getClassSettings()])
  const sched = schedule.find(s => s.classType === classId)
  const { dropin } = classPrices(classId, classSettings)
  const description = `${m.lead}${sched ? ` — every ${formatSlot(sched)}` : ''}. No experience needed, judgment-free studio for women on Portland's inner east side. Drop-in $${dropin}. Book online.`
  return {
    title: m.title,
    description,
    keywords: m.keywords,
    alternates: { canonical: `https://bounce-lab.com/classes/${slug}` },
    openGraph: {
      title: m.title,
      description,
      url: `https://bounce-lab.com/classes/${slug}`,
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: m.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: m.title,
      description,
      images: ['/og-image-v2.jpg'],
    },
  }
}

export default async function ClassPage({ params }: Props) {
  const { slug } = await params
  const classId = SLUG_TO_ID[slug]
  if (!classId) notFound()

  const [schedule, photoPositions, reviewsData, closureList, nextByClass] = await Promise.all([getSchedule(), getClassSettings(), getGoogleReviews(), getUpcomingClosures(), getNextBookable()])
  const breaks = closureList.filter(c => c.classType == null || c.classType === SLUG_TO_ID[slug])
  const cls = CLASS_STATIC[classId]
  const sched = schedule.find(s => s.classType === classId)
  const dayName = sched ? DAY_NAMES[sched.dayOfWeek] : ''
  const photo = photoPositions[classId]?.photoUrl ?? cls.photo
  preload(photo, { as: 'image', fetchPriority: 'high' })
  const photoPos = photoPositions[classId]?.photoPosition ?? '50% 50%'
  const texts = photoPositions[classId]?.modalTexts ?? cls.modalTexts
  const prices = classPrices(classId, photoPositions)
  const seo = CLASS_SEO[classId]
  const sections = seo.sections(sched)
  const address = classAddress(classId, photoPositions)
  const otherId = classId === 'twerk' ? 'highheels' : 'twerk'
  const otherAddress = classAddress(otherId, photoPositions)
  const faqs = seo.faqs(sched, prices, address)

  const isBeginnerFriendly = cls.modalEyebrow.includes('Beginner Friendly')
  const ctaLabel = `${CTA_VERB[classId]} Your First ${cls.label} Class — $${prices.dropin}`
  const nextSession = nextByClass[classId]
  // Straight to the details form with the soonest open date already picked.
  const bookHref = nextSession ? `/book?session=${nextSession.id}` : cls.bookUrl
  const nextLeft = nextSession ? Math.max(0, nextSession.capacity - nextSession.booked) : 0

  const { reviews } = reviewsData
  const matchedReview = reviews.find(r => CLASS_KEYWORDS[classId].some(k => r.text.toLowerCase().includes(k)))
  const featuredReview = matchedReview ?? reviews[0] ?? null
  const isReviewClassSpecific = Boolean(matchedReview)

  const otherClasses = Object.entries(ID_TO_SLUG)
    .filter(([id]) => id !== classId)
    .map(([id, s]) => ({ id, slug: s, label: CLASS_STATIC[id as keyof typeof CLASS_STATIC].label }))

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://bounce-lab.com' },
      { '@type': 'ListItem', position: 2, name: 'Classes', item: 'https://bounce-lab.com/#classes' },
      { '@type': 'ListItem', position: 3, name: `${cls.label} Classes Portland`, item: `https://bounce-lab.com/classes/${slug}` },
    ],
  }

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: `${cls.label} Dance Class in Portland, OR`,
    description: cls.desc,
    provider: {
      '@type': 'DanceSchool',
      name: 'bounce lab Dance Studio',
      url: 'https://bounce-lab.com',
      telephone: '+15034220858',
      '@id': 'https://bounce-lab.com/#business',
      address: MAIN_POSTAL_ADDRESS,
    },
    areaServed: [
      { '@type': 'City', name: 'Portland', containedIn: { '@type': 'State', name: 'Oregon' } },
      { '@type': 'City', name: 'Vancouver', containedIn: { '@type': 'State', name: 'Washington' } },
    ],
    offers: {
      '@type': 'Offer',
      price: prices.dropin.toString(),
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: `https://bounce-lab.com${cls.bookUrl}`,
    },
    url: `https://bounce-lab.com/classes/${slug}`,
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(faqs)) }} />
      <TrackPageView event="class_page_view" params={{ class_slug: slug, class_name: cls.label }} />

      {/* HERO */}
      <section className="cls-hero">
        <div className="cls-hero-img">
          <img src={photo} alt={`${cls.label} class Portland Oregon`} style={{ objectPosition: photoPos }} fetchPriority="high" decoding="async" />
        </div>
        <div className="cls-hero-overlay" />
        <div className="cls-hero-content">
          {(() => {
            const ph = challengePhase(studioTodayIso())
            return ph === 'closed' ? null : (
              <Link href="/new-year-challenge" className="mk-hero-promo">
                ✨ <b>12-Class Dance Challenge</b> · ${CHALLENGE.price}<span> · {ph === 'open' ? `until ${fmtShort(CHALLENGE.salesClose)}` : `sign-ups open ${fmtShort(CHALLENGE.salesOpen)}`}</span> →
              </Link>
            )
          })()}
          <p className="mk-eyebrow">{cls.modalEyebrow}</p>
          <h1 className="cls-hero-title">
            {cls.label} Dance Classes <span>in Portland, OR</span>
          </h1>
          {sched && (
            <p className="cls-hero-meta">
              Every {dayName} · {sched.timeDisplay} · {sched.duration}
            </p>
          )}
          <div className="cls-hero-btns">
            <TrackedLink href={bookHref} className="btn-hero-primary" event="book_cta_clicked" params={{ class_slug: slug, class_name: cls.label, placement: 'hero' }}>
              {ctaLabel}
            </TrackedLink>
            <Link href="/#classes" className="btn-hero-outline">All Classes</Link>
          </div>
          <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 14 }}>
            {nextSession
              ? <>Next class: <strong>{whenLabel(nextSession.date)} · {fmtClock(nextSession.startTime)}</strong>{nextLeft <= 5 && <> · {nextLeft} spot{nextLeft === 1 ? '' : 's'} left</>}</>
              : <>{dayName} · {sched?.timeDisplay} · {isBeginnerFriendly ? 'Beginner Friendly' : cls.level}</>}
          </p>
          <p className="mk-trust mk-trust--dark">{TRUST_LINE}</p>
          {breaks.map(c => (
            <p key={c.id} className="mk-hero-closure" style={{ textAlign: 'left' }}>🌴 {closureNotice(c)}</p>
          ))}
        </div>
      </section>

      {INSIDE[classId] && (
        <section className="cls-inside">
          <div className="cls-inside-head">
            <div>
              <p className="mk-eyebrow">Inside a real class</p>
              <h2 className="mk-section-title" style={{ margin: 0 }}>This is what {cls.label.toLowerCase()} class looks like</h2>
            </div>
            <TrackedLink href={bookHref} className="btn-outline-dark" event="book_cta_clicked" params={{ class_slug: slug, class_name: cls.label, placement: 'gallery' }}>
              Book your first class →
            </TrackedLink>
          </div>
          <ClassGallery items={INSIDE[classId]!} />
        </section>
      )}

      {/* CONTENT + SIDEBAR */}
      <section className="cls-content">
        <div className="cls-text">
          <p className="mk-eyebrow">About this class</p>
          <h2 className="mk-section-title" style={{ marginBottom: 32 }}>{cls.label} Class at bounce lab</h2>
          {texts.map((t, i) => (
            <p key={i} className="mk-section-body" style={{ marginBottom: 20 }}>{t}</p>
          ))}
          {FIRST_CLASS[classId] && (
            <div className="cls-first">
              <p className="cls-first-title">Your first class, step by step</p>
              <ol>
                {FIRST_CLASS[classId]!.steps.map(st => <li key={st}>{st}</li>)}
              </ol>
              <p className="cls-first-bring"><strong>Bring:</strong> {FIRST_CLASS[classId]!.bring} <Link href={FIRST_CLASS[classId]!.guide}>What to wear →</Link></p>
            </div>
          )}
          <TrackedLink href={bookHref} className="btn-outline-dark" style={{ marginTop: 12 }} event="book_cta_clicked" params={{ class_slug: slug, class_name: cls.label, placement: 'content' }}>
            Book {cls.label} →
          </TrackedLink>
        </div>

        <div className="cls-sidebar">
          <div className="cls-meta-card">
            <p className="mk-eyebrow">Class details</p>
            <div className="cls-meta-grid">
              <div className="cls-meta-item">
                <span className="cls-meta-k">Level</span>
                <span className="cls-meta-v">{cls.level}</span>
              </div>
              {sched && (
                <>
                  <div className="cls-meta-item">
                    <span className="cls-meta-k">Day</span>
                    <span className="cls-meta-v">Every {dayName}</span>
                  </div>
                  <div className="cls-meta-item">
                    <span className="cls-meta-k">Time</span>
                    <span className="cls-meta-v">{sched.timeDisplay}</span>
                  </div>
                  <div className="cls-meta-item">
                    <span className="cls-meta-k">Duration</span>
                    <span className="cls-meta-v">{sched.duration}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="cls-price-card">
            <p className="mk-eyebrow">Pricing</p>
            <div className="cls-price-row">
              <span className="cls-price-label">Drop-in</span>
              <span className="cls-price-val">${prices.dropin} <span style={{ fontSize: 14, fontStyle: 'normal', color: '#6B6059' }}>/ class</span></span>
            </div>
            {prices.monthly != null && (
              <div className="cls-price-row">
                <span className="cls-price-label">Monthly pass</span>
                <span className="cls-price-val">${prices.monthly} <span style={{ fontSize: 14, fontStyle: 'normal', color: '#6B6059' }}>/ mo</span></span>
              </div>
            )}
            <TrackedLink href={bookHref} className="btn-price" style={{ marginTop: 32 }} event="book_cta_clicked" params={{ class_slug: slug, class_name: cls.label, placement: 'sidebar' }}>
              Reserve Your Spot
            </TrackedLink>

            <ScheduleInterestForm classId={classId} className={cls.label} />
          </div>
        </div>
      </section>

      {/* DETAILS — long-form copy for search; day/time/price come from live data */}
      <section className="cls-details">
        {sections.map(sec => (
          <div key={sec.heading} className="cls-details-block">
            <h2 className="cls-details-title">{sec.heading}</h2>
            {sec.paragraphs.map((p, i) => <p key={i} className="mk-section-body">{p}</p>)}
            {sec.bullets && (
              <ul className="cls-details-list">
                {sec.bullets.map(b => <li key={b}>{b}</li>)}
              </ul>
            )}
          </div>
        ))}
        <div className="cls-details-block">
          <h2 className="cls-details-title">Your Instructor</h2>
          <p className="mk-section-body">
            Classes are taught by <Link href="/instructor" style={{ color: 'var(--pink)' }}>Iryna Pytska</Link>, founder of bounce lab — dancing for 20 years, a former professional dancer and teaching twerk and heels since 2022. She created the studio as a place where women can
            reconnect with themselves and each other through dance — no judgment, no experience needed. Follow her on{' '}
            <InstagramLink href="https://www.instagram.com/iryna.pytska" style={{ color: 'var(--pink)' }}>Instagram</InstagramLink>{' '}
            to see what we dance in class.
          </p>
        </div>
        <div className="cls-details-block">
          <h2 className="cls-details-title">Beginner Guides</h2>
          <ul className="cls-details-list">
            {GUIDES.filter(g => g.classSlug === slug || g.classSlug === 'both').map(g => (
              <li key={g.slug}><Link href={`/guides/${g.slug}`} style={{ color: 'var(--pink)' }}>{g.title}</Link></li>
            ))}
          </ul>
        </div>
        <div className="cls-details-block">
          <h2 className="cls-details-title">Where &amp; When</h2>
          <p className="mk-section-body">
            {sched ? <>Every <strong>{formatSlot(sched)}</strong> ({sched.duration}) at </> : <>At </>}
            <a href={directionsUrl(address)} target="_blank" rel="noopener" style={{ color: 'var(--pink)' }}>{address}</a>.
            {' '}Drop-in ${prices.dropin}{prices.monthly != null && <> · Monthly Pass ${prices.monthly}</>}.
          </p>
          {breaks.map(c => (
            <p key={c.id} className="mk-section-body" style={{ marginTop: 8, color: 'var(--pink)', fontWeight: 600 }}>🌴 {closureNotice(c)}</p>
          ))}
          {otherAddress !== address && (
            <p className="mk-section-body" style={{ marginTop: 8 }}>
              Heads up: {CLASS_STATIC[otherId].label} classes are in a different studio ({otherAddress}), so check the address in your booking email before you go.
            </p>
          )}
        </div>
      </section>

      {/* FAQ */}
      <section className="mk-faq" id="faq">
        <div className="mk-faq-head">
          <div>
            <p className="mk-eyebrow">Common questions</p>
            <h2 className="mk-section-title">{cls.label} Class FAQ</h2>
          </div>
        </div>
        <div className="faq-list">
          {faqs.map(({ q, a }) => (
            <details key={q} className="faq-item">
              <summary>{q}</summary>
              <p className="faq-answer">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* OTHER CLASSES */}
      <section style={{ padding: '72px 72px', borderBottom: '1px solid var(--border)', background: 'var(--card)' }}>
        <p className="mk-eyebrow">Also at bounce lab</p>
        <h2 className="mk-section-title" style={{ marginBottom: 40 }}>Other Classes</h2>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${otherClasses.length},1fr)`, gap: '1px', background: 'var(--border)' }}>
          {otherClasses.map(({ id, slug: s, label }) => {
            const other = CLASS_STATIC[id as keyof typeof CLASS_STATIC]
            const otherSched = schedule.find(sc => sc.classType === id)
            const otherPhoto = photoPositions[id]?.photoUrl ?? other.photo
            const otherPos = photoPositions[id]?.photoPosition ?? '50% 50%'
            return (
              <Link key={id} href={`/classes/${s}`} style={{ display: 'block', background: 'var(--cream)', textDecoration: 'none', position: 'relative', overflow: 'hidden' }}>
                <div style={{ aspectRatio: '16/7', overflow: 'hidden', position: 'relative' }}>
                  <img src={otherPhoto} alt={`${label} Portland`} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: otherPos, transition: 'transform 0.6s ease' }} />
                  <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, transparent 40%, rgba(0,0,0,0.7) 100%)' }} />
                  <div style={{ position: 'absolute', bottom: 28, left: 32 }}>
                    {otherSched && <p className="mk-eyebrow" style={{ color: 'rgba(255,255,255,0.6)', marginBottom: 6 }}>{DAY_NAMES[otherSched.dayOfWeek]} · {otherSched.timeDisplay}</p>}
                    <p style={{ fontFamily: 'var(--font-cormorant)', fontSize: 'clamp(28px,3vw,42px)', fontStyle: 'italic', color: 'white', lineHeight: 1 }}>{label}</p>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      {/* SOCIAL PROOF */}
      {featuredReview && (
        <section className="cls-proof">
          <div className="cls-proof-inner">
            <p className="mk-eyebrow">{isReviewClassSpecific ? `What students say about ${cls.label}` : 'What our students say'}</p>
            <div className="mk-review-card">
              <div className="mk-review-stars">
                {Array.from({ length: featuredReview.rating }).map((_, j) => (
                  <svg key={j} viewBox="0 0 20 20" fill="var(--pink)" style={{ width: 14, height: 14 }}>
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                  </svg>
                ))}
              </div>
              <p className="mk-review-text">{featuredReview.text.length > 260 ? featuredReview.text.slice(0, 260) + '…' : featuredReview.text}</p>
              <div className="mk-review-author">
                {featuredReview.authorPhoto && (
                  <img src={featuredReview.authorPhoto} alt={featuredReview.authorName} className="mk-review-avatar" referrerPolicy="no-referrer" />
                )}
                <div>
                  <p className="mk-review-name">{featuredReview.authorName}</p>
                  <p className="mk-review-time">Google review · {featuredReview.relativeTime}</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="mk-cta">
        <p className="mk-cta-pre">Ready to start?</p>
        <h2 className="mk-cta-title">Join {cls.label} in Portland</h2>
        <p className="mk-cta-sub">No experience needed. Just show up, feel the music, and let your body do the rest.</p>
        <TrackedLink href={bookHref} className="btn-cta" event="book_cta_clicked" params={{ class_slug: slug, class_name: cls.label, placement: 'final_cta' }}>
          {ctaLabel}
        </TrackedLink>
        <p className="mk-trust">{TRUST_LINE}</p>
      </section>
    </>
  )
}
