'use client'

import { useEffect, useState } from 'react'

/** Phone bar for the challenge page, shown after the first screen (same rule as StickyBookBar). */
export default function ChallengeStickyBar({ text, href = '#join', button = 'Join' }: { text: React.ReactNode; href?: string; button?: string }) {
  const [pastHero, setPastHero] = useState(false)
  const [atTarget, setAtTarget] = useState(false)
  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > window.innerHeight * 0.8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    // Hide while the place the button points to (#join / #remind) is on screen: you're already
    // there, and the bar would cover the last "Join" button.
    const target = document.querySelector(href)
    const io = target ? new IntersectionObserver(([e]) => setAtTarget(e.isIntersecting), { threshold: 0.05 }) : null
    if (target && io) io.observe(target)
    return () => { window.removeEventListener('scroll', onScroll); io?.disconnect() }
  }, [href])
  const shown = pastHero && !atTarget
  return (
    <div className={`nyc-sticky${shown ? ' is-shown' : ''}`} aria-hidden={!shown}>
      <p>{text}</p>
      <a href={href} tabIndex={shown ? 0 : -1}>{button}</a>
    </div>
  )
}
