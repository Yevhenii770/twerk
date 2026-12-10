'use client'

import { useEffect, useRef } from 'react'

export type GalleryItem = { type: 'video' | 'photo'; src: string; poster?: string; alt: string }

/** Short muted clip: plays only while on screen, never for people who asked for reduced motion. */
function Clip({ item }: { item: GalleryItem }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause() }, { threshold: 0.3 })
    io.observe(v)
    return () => io.disconnect()
  }, [])
  return <video ref={ref} src={item.src} poster={item.poster} muted loop playsInline preload="metadata" aria-label={item.alt} />
}

export default function ClassGallery({ items }: { items: GalleryItem[] }) {
  return (
    <div className="cls-gallery">
      {items.map(it => (
        <figure key={it.src} className="cls-gallery-tile">
          {it.type === 'video' ? <Clip item={it} /> : <img src={it.src} alt={it.alt} loading="lazy" />}
        </figure>
      ))}
    </div>
  )
}
