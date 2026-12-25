import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = { refunds: 0, recentAlert: false, call: 0 }
const notified: string[] = []
vi.mock('@/lib/email', () => ({ sendAdminAlertEmail: async (s: string) => { notified.push(s) } }))
vi.mock('@/lib/alerts', () => ({ alertAdminError: async () => {}, alertAdmin: async () => {} }))
vi.mock('@/db', () => {
  const chain = (result: () => unknown) => {
    const c: Record<string, unknown> = {}
    for (const k of ['from', 'where']) c[k] = () => c
    c.limit = async () => result()
    c.then = (res: (v: unknown) => void) => res(result())
    return c
  }
  return { db: { select: () => { state.call++; return state.call === 1 ? chain(() => [{ n: state.refunds }]) : chain(() => (state.recentAlert ? [{ id: 1 }] : [])) } } }
})

import { afterSelfRefund, LIMITS } from '@/lib/abuse'

describe('refund spike alert', () => {
  beforeEach(() => { notified.length = 0; state.recentAlert = false; state.call = 0 })
  it('stays quiet below the daily limit', async () => {
    state.refunds = LIMITS.siteRefundsPerDay - 1
    await afterSelfRefund()
    expect(notified).toHaveLength(0)
  })
  it('alerts once the site reaches the limit', async () => {
    state.refunds = LIMITS.siteRefundsPerDay
    await afterSelfRefund()
    expect(notified).toEqual(['Refund spike on bounce-lab.com'])
  })
  it('does not alert again within 24h', async () => {
    state.refunds = LIMITS.siteRefundsPerDay + 3
    state.recentAlert = true
    await afterSelfRefund()
    expect(notified).toHaveLength(0)
  })
})
