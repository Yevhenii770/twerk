import { describe, it, expect } from 'vitest'
import { describeVisit, cleanSource, sourceChannel, sourceLabel } from '@/lib/attribution'

const site = 'https://bounce-lab.com'
describe('describeVisit', () => {
  it('reads UTM tags and the landing page', () => {
    expect(describeVisit(`${site}/new-year-challenge?utm_source=instagram&utm_medium=social&utm_campaign=ny_challenge`, '')).toBe('utm:instagram/social/ny_challenge @/new-year-challenge')
    expect(describeVisit(`${site}/?utm_source=google&utm_medium=maps&utm_campaign=gbp`, '')).toBe('utm:google/maps/gbp')
  })
  it('our own ?from= tag wins', () => {
    expect(describeVisit(`${site}/book?from=guide-how-to-twerk&utm_source=x`, '')).toBe('from:guide-how-to-twerk @/book')
  })
  it('ad clicks and referrers', () => {
    expect(describeVisit(`${site}/?gclid=abc`, '')).toBe('ads:google')
    expect(describeVisit(`${site}/classes/twerk`, 'https://www.google.com/')).toBe('ref:google.com @/classes/twerk')
    expect(describeVisit(`${site}/`, 'https://chatgpt.com/')).toBe('ref:chatgpt.com')
    expect(describeVisit(`${site}/book`, `${site}/classes/twerk`)).toBe('direct @/book')
    expect(describeVisit(`${site}/`, '')).toBe('direct')
  })
  it('server keeps the format and drops junk', () => {
    expect(cleanSource('utm:instagram/social/ny_challenge @/new-year-challenge')).toBe('utm:instagram/social/ny_challenge @/new-year-challenge')
    expect(cleanSource('<script>')).toBe('script')
    expect(cleanSource('')).toBeNull()
  })
  it('admin labels', () => {
    expect(sourceChannel('utm:instagram/social/ny_challenge @/x')).toBe('Instagram · ny_challenge')
    expect(sourceChannel('utm:google/maps/gbp')).toBe('Google · maps · gbp')
    expect(sourceChannel('ref:google.com @/classes/twerk')).toBe('Google (search or Maps)')
    expect(sourceChannel('ref:chatgpt.com')).toBe('ChatGPT')
    expect(sourceChannel('from:guide-how-to-twerk @/book')).toBe('guide “how to twerk”')
    expect(sourceChannel('guide-how-to-twerk')).toBe('guide “how to twerk”')
    expect(sourceChannel('email-followup')).toBe('thank-you email (came back)')
    expect(sourceChannel(null)).toBe('Not recorded')
    expect(sourceLabel('ref:chatgpt.com @/classes/twerk')).toBe('ChatGPT → /classes/twerk')
  })
})
