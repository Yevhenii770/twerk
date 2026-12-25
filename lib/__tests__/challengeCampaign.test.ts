import { describe, it, expect, vi } from 'vitest'
vi.mock('@/db', () => ({ db: {} }))
import { campaignForDate } from '@/lib/challengeCampaign'
import { unsubscribeToken, validUnsubscribe } from '@/lib/unsubscribe'

describe('challenge campaign', () => {
  it('goes out on sign-ups open day and 2 days before close, nowhere else', () => {
    expect(campaignForDate('2027-01-05')).toBe('open')
    expect(campaignForDate('2027-01-20')).toBe('last')
    expect(campaignForDate('2027-01-04')).toBeNull()
    expect(campaignForDate('2027-01-21')).toBeNull()
    expect(campaignForDate('2026-12-25')).toBeNull()
  })
  it('unsubscribe links are signed per email', () => {
    const t = unsubscribeToken('Anna@Example.com ')
    expect(validUnsubscribe('anna@example.com', t)).toBe(true)
    expect(validUnsubscribe('other@example.com', t)).toBe(false)
    expect(validUnsubscribe('anna@example.com', 'x')).toBe(false)
  })
})
