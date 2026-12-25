'use client'

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'

export default function HeaderScrollClient({ user, challenge = false }: { user?: { role: string } | null; challenge?: boolean }) {
  const pathname = usePathname()
  const isHome = pathname === '/'
  const [scrolled, setScrolled] = useState(!isHome)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    setScrolled(!isHome || window.scrollY > 60)
    const onScroll = () => setScrolled(!isHome || window.scrollY > 60)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [isHome])

  useEffect(() => {
    if (menuOpen) {
      const scrollY = window.scrollY
      document.body.style.overflow = 'hidden'
      document.body.style.position = 'fixed'
      document.body.style.top = `-${scrollY}px`
      document.body.style.width = '100%'
    } else {
      const top = document.body.style.top
      document.body.style.overflow = ''
      document.body.style.position = ''
      document.body.style.top = ''
      document.body.style.width = ''
      if (top) window.scrollTo(0, -parseInt(top))
    }
    return () => {
      document.body.style.overflow = ''
      document.body.style.position = ''
      document.body.style.top = ''
      document.body.style.width = ''
    }
  }, [menuOpen])

  const close = () => setMenuOpen(false)

  const scrollTo = (id: string) => (e: React.MouseEvent) => {
    if (isHome) {
      e.preventDefault()
    }
    // Restore body before scrolling (fixed body blocks scrollIntoView)
    const top = document.body.style.top
    document.body.style.overflow = ''
    document.body.style.position = ''
    document.body.style.top = ''
    document.body.style.width = ''
    if (top) window.scrollTo(0, -parseInt(top))
    setMenuOpen(false)
    if (isHome) {
      requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
      })
    }
  }

  return (
    <>
      <header className={`mk-header${scrolled ? ' scrolled' : ''}${menuOpen ? ' menu-open' : ''}`}>
        <Link href="/" className="header-logo">
          <Image src="/logo.png" alt="bounce lab" width={120} height={36} priority />
        </Link>

        <nav className="nav-links">
          <div className="nav-dropdown">
            <Link href="/#classes" onClick={scrollTo('classes')}>Classes</Link>
            <div className="nav-dropdown-menu">
              <Link href="/classes/twerk">Twerk</Link>
              <Link href="/classes/high-heels">High Heels</Link>
            </div>
          </div>
          <Link href="/#schedule" onClick={scrollTo('schedule')}>Schedule</Link>
          <Link href="/#pricing" onClick={scrollTo('pricing')}>Pricing</Link>
          {challenge && <Link href="/new-year-challenge" className="nav-challenge">Challenge ✨</Link>}
          <Link href="/#about" onClick={scrollTo('about')}>Studio</Link>
        </nav>

        <div className="header-right">
          {user && (
            <Link href={'/admin'} className="btn-signin">
              Dashboard
            </Link>
          )}
          <Link href="/book" className="btn-book">Book a Class</Link>
        </div>

        <div className="header-mobile-right">
          <Link href="/book" className="btn-book-mobile">Book</Link>
          <button
            className={`mk-hamburger${menuOpen ? ' open' : ''}`}
            onClick={() => setMenuOpen(v => !v)}
            aria-label="Menu"
          >
            <span /><span /><span />
          </button>
        </div>
      </header>

      <div className={`mk-mobile-menu${menuOpen ? ' open' : ''}`}>
        <Link href="/#classes" onClick={scrollTo('classes')}>Classes</Link>
        <Link href="/classes/twerk" onClick={close} style={{ fontSize: 20, paddingLeft: 20, color: 'var(--mid)' }}>— Twerk</Link>
        <Link href="/classes/high-heels" onClick={close} style={{ fontSize: 20, paddingLeft: 20, color: 'var(--mid)' }}>— High Heels</Link>
        <Link href="/#schedule" onClick={scrollTo('schedule')}>Schedule</Link>
        <Link href="/#pricing" onClick={scrollTo('pricing')}>Pricing</Link>
        {challenge && <Link href="/new-year-challenge" onClick={close} style={{ color: 'var(--pink)' }}>12-Class Challenge ✨</Link>}
        <Link href="/#about" onClick={scrollTo('about')}>Studio</Link>
        {user && (
          <Link href={'/admin'} onClick={close}>
            Dashboard
          </Link>
        )}
        <Link href="/book" className="btn-book" onClick={close}>Book a Class</Link>
      </div>
    </>
  )
}
