import { describe, expect, it } from 'vitest'
import { toAccount } from './account-redirect'

// 27 §1 route map: the old section URLs land on Account's anchors or on Billing, with the return
// states kept.
const thrown = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    return (error as { options: unknown }).options
  }
  throw new Error('expected a redirect')
}

describe('toAccount', () => {
  it('sends /settings/plan to /settings/billing', () => {
    expect(thrown(() => toAccount('billing', {}))).toMatchObject({
      to: '/settings/billing',
      search: {},
      replace: true,
    })
  })

  it('sends /settings/profile?checkout=success to /settings/billing with the query', () => {
    expect(thrown(() => toAccount('profile', { checkout: 'success' }))).toMatchObject({
      to: '/settings/billing',
      search: { checkout: 'success' },
      replace: true,
    })
  })

  it('keeps ?confirm=delete on the way to #privacy', () => {
    expect(thrown(() => toAccount('privacy', { confirm: 'delete' }))).toMatchObject({
      to: '/settings/account',
      hash: 'privacy',
      search: { confirm: 'delete' },
    })
  })

  it('drops values Account does not understand', () => {
    expect(
      thrown(() => toAccount('profile', { checkout: 'sideways', confirm: 1, other: 'x' })),
    ).toMatchObject({ to: '/settings/account', hash: 'profile', search: {} })
  })

  it('drops an unknown checkout state on the way to Billing', () => {
    expect(thrown(() => toAccount('billing', { checkout: 'sideways' }))).toMatchObject({
      to: '/settings/billing',
      search: {},
    })
  })
})
