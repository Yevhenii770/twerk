'use client'

import { useEffect } from 'react'
import { describeVisit } from '@/lib/attribution'

const KEY = 'bl_src'
const DAYS_90 = 90 * 24 * 60 * 60 * 1000

/**
 * Remembers where this visitor came from, so the booking can be credited to it even if they
 * book days later. First touch wins (kept 90 days), except that a later visit carrying real
 * tags (utm / from / ad click) replaces a plain "direct" or referral one. No cookies; localStorage only.
 */
export default function SourceTracker() {
  useEffect(() => {
    try {
      const now = describeVisit(window.location.href, document.referrer)
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as { s: string; t: number } | null
      const fresh = saved && Date.now() - saved.t < DAYS_90
      const tagged = /^(utm|from|ads):/.test(now)
      const savedTagged = fresh && /^(utm|from|ads):/.test(saved!.s)
      if (!fresh || (tagged && !savedTagged)) localStorage.setItem(KEY, JSON.stringify({ s: now, t: Date.now() }))
    } catch { /* storage blocked */ }
  }, [])
  return null
}

/** For checkout: the remembered source, or this page's own. */
export function currentSource(): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as { s: string } | null
    return saved?.s || describeVisit(window.location.href, document.referrer)
  } catch { return undefined }
}
