import { describe, it, expect, afterEach } from 'vitest'
import { CHALLENGE, challengeRefundCheck, challengeCompare, challengePhase, challengeProgress, challengeBalance, canBookChallengeClass, canCancelChallengeClass, spotsLabel, spotsLeft, validUntil } from '@/lib/challenge'

describe('12-Class Challenge', () => {
  afterEach(() => { delete process.env.CHALLENGE_PHASE })

  it('phase follows the sign-up window (Jan 5 – Jan 22 inclusive)', () => {
    expect(challengePhase('2026-12-25')).toBe('before')
    expect(challengePhase('2027-01-05')).toBe('open')
    expect(challengePhase('2027-01-22')).toBe('open')
    expect(challengePhase('2027-01-23')).toBe('closed')
  })

  it('dev override forces a phase', () => {
    process.env.CHALLENGE_PHASE = 'open'
    expect(challengePhase('2026-12-25')).toBe('open')
  })

  it('compares with live prices, no made-up "was" price', () => {
    expect(challengeCompare(30, 100, 4)).toEqual({ viaDropin: 360, viaMonthly: 300, saveVsMonthly: 60, saveVsDropin: 120 })
    expect(challengeCompare(30, null, 4).viaMonthly).toBeNull()
  })

  it('balance: 12 minus booked classes; cancelled ones go back', () => {
    const c = (id: number, date: string, status = 'paid', attended: boolean | null = null) => ({ id, date, startTime: '19:00', status, attended })
    const b = challengeBalance([c(1, '2027-01-21', 'paid', true), c(2, '2027-01-22', 'paid', false), c(3, '2027-01-28'), c(4, '2027-01-29', 'cancelled')], '2027-01-25')
    expect(b.done).toBe(1)
    expect(b.missed).toBe(1)
    expect(b.upcoming).toHaveLength(1)
    expect(b.left).toBe(9)
    expect(b.firstDate).toBe('2027-01-21')
    expect(b.validUntil).toBe('2027-05-05')
  })

  it('booking: free choice, twice a week fine, but not past 15 weeks or beyond 12', () => {
    const c = (id: number, date: string) => ({ id, date, startTime: '19:00', status: 'paid', attended: null })
    const bal = challengeBalance([c(1, '2027-01-21'), c(2, '2027-01-22')], '2027-01-10')
    expect(canBookChallengeClass({ balance: bal, sessionDate: '2027-01-28', alreadyBooked: false }).ok).toBe(true)
    expect(canBookChallengeClass({ balance: bal, sessionDate: '2027-01-28', alreadyBooked: true }).ok).toBe(false)
    expect(canBookChallengeClass({ balance: bal, sessionDate: '2027-05-06', alreadyBooked: false }).ok).toBe(false)
    const full = challengeBalance(Array.from({ length: 12 }, (_, i) => c(i, `2027-02-${String(i + 1).padStart(2, '0')}`)), '2027-01-10')
    expect(full.left).toBe(0)
    expect(canBookChallengeClass({ balance: full, sessionDate: '2027-02-20', alreadyBooked: false }).ok).toBe(false)
  })

  it('cancel a class up to 2 hours before', () => {
    const start = new Date('2027-01-21T19:00:00-08:00')
    expect(canCancelChallengeClass(start, new Date('2027-01-21T16:59:00-08:00'))).toBe(true)
    expect(canCancelChallengeClass(start, new Date('2027-01-21T17:01:00-08:00'))).toBe(false)
  })

  it('10 passes in total', () => {
    expect(spotsLeft(0)).toBe(10)
    expect(spotsLeft(7)).toBe(3)
    expect(spotsLeft(12)).toBe(0)
  })

  it('spots label', () => {
    expect(spotsLabel(CHALLENGE.totalPasses)).toBe('Only 10 passes available')
    expect(spotsLabel(1)).toBe('Only 1 pass left')
    expect(spotsLabel(4)).toBe('Only 4 passes left')
    expect(spotsLabel(0)).toBe('Sold out')
  })

  it('valid 15 weeks from the first class', () => {
    expect(validUntil('2027-01-21')).toBe('2027-05-05')
  })

  it('progress: attended or past-and-unmarked counts, no-show does not', () => {
    const items = [
      { date: '2027-01-21', attended: true },
      { date: '2027-01-28', attended: false },
      { date: '2027-02-04', attended: null },
      { date: '2027-02-11', attended: null },
    ]
    expect(challengeProgress(items, '2027-02-10')).toMatchObject({ done: 2, total: 4, milestone: 'halfway there 💪' })
    expect(challengeProgress(items.map(i => ({ ...i, attended: null })), '2027-01-01').milestone).toBe('let’s do this ✨')
  })

  describe('30-minute refund with abuse guards', () => {
    const paidAt = new Date('2027-01-06T18:00:00Z')
    const first = new Date('2027-01-22T03:00:00Z')
    const at = (min: number) => new Date(paidAt.getTime() + min * 60_000)
    const base = { paidAt, firstClassStart: first, transferred: false, refundedBefore: false }

    it('full refund within 30 minutes', () => {
      const r = challengeRefundCheck({ ...base, now: at(29) })
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.until.toISOString()).toBe('2027-01-06T18:30:00.000Z')
    })
    it('not at or after 30 minutes, even with weeks before the first class', () => {
      expect(challengeRefundCheck({ ...base, now: at(30) })).toEqual({ ok: false, reason: 'expired' })
      expect(challengeRefundCheck({ ...base, now: at(60 * 24) })).toEqual({ ok: false, reason: 'expired' })
    })
    it('not once the first class has started (buy at 6:50, dance, refund at 7:15)', () => {
      const lateBuy = new Date('2027-01-22T02:50:00Z')
      expect(challengeRefundCheck({ ...base, paidAt: lateBuy, now: new Date('2027-01-22T03:15:00Z') })).toEqual({ ok: false, reason: 'class_started' })
    })
    it('not after passing the classes to a friend', () => {
      expect(challengeRefundCheck({ ...base, transferred: true, now: at(5) })).toEqual({ ok: false, reason: 'transferred' })
    })
    it('only once per person: a second pass after a refund is final', () => {
      expect(challengeRefundCheck({ ...base, refundedBefore: true, now: at(1) })).toEqual({ ok: false, reason: 'already_refunded_before' })
    })
  })
})
