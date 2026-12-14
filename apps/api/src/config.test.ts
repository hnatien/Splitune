import { describe, expect, it } from 'vitest'
import { configFromEnv } from './config.ts'

const base = {
  APP_URL: 'http://localhost:3000/',
  BETTER_AUTH_URL: 'http://localhost:3000',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  BILLING_WEBHOOK_SECRET: 'w'.repeat(16),
  ANALYTICS_SALT: 's'.repeat(16),
}

describe('configFromEnv', () => {
  it('defaults CORS to the app origin and disables Google without credentials', () => {
    const config = configFromEnv(base)
    expect(config.corsOrigins).toEqual(['http://localhost:3000'])
    expect(config.google).toBeUndefined()
    expect(
      configFromEnv({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: '' }).google,
    ).toBe(undefined)
    expect(
      configFromEnv({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }).google,
    ).toEqual({ clientId: 'id', clientSecret: 's' })
  })

  it('parses origin lists and flags', () => {
    const config = configFromEnv({
      ...base,
      CORS_ORIGINS: 'https://splitune.up.railway.app, http://localhost:3000',
      TRUST_PROXY: 'true',
      SMTP_HOST: 'smtp.example.com',
      SMTP_SECURE: 'true',
      EMAIL_FROM: 'Splitune <no-reply@splitune.localhost>',
    })
    expect(config.corsOrigins).toEqual(['https://splitune.up.railway.app', 'http://localhost:3000'])
    expect(config.trustProxy).toBe(true)
    expect(config.smtp).toMatchObject({ host: 'smtp.example.com', port: 587, secure: true })
  })

  it('sends no email without SMTP_HOST, and needs EMAIL_FROM with it', () => {
    expect(configFromEnv(base).smtp).toBeUndefined()
    expect(() => configFromEnv({ ...base, SMTP_HOST: 'smtp.example.com' })).toThrow(/EMAIL_FROM/)
  })

  it('names bad settings without echoing their values', () => {
    expect(() => configFromEnv({ ...base, BETTER_AUTH_SECRET: 'short-secret' })).toThrow(
      /BETTER_AUTH_SECRET/,
    )
    expect(() => configFromEnv({ ...base, BETTER_AUTH_SECRET: 'short-secret' })).not.toThrow(
      /short-secret/,
    )
    expect(() => configFromEnv({ ...base, CORS_ORIGINS: '*' })).toThrow()
    expect(() => configFromEnv({ ...base, ANALYTICS_SALT: 'short' })).toThrow(/ANALYTICS_SALT/)
    expect(() => configFromEnv({ ...base, BILLING_WEBHOOK_SECRET: 'short' })).toThrow(
      /BILLING_WEBHOOK_SECRET/,
    )
  })

  it('reads mock billing prices and keeps the dev clock off by default', () => {
    const config = configFromEnv(base)
    expect(config.billing).toMatchObject({
      provider: 'mock',
      currency: 'USD',
      priceMinor: {
        paid_monthly: 999,
        paid_yearly: 7999,
        ultra_monthly: 1999,
        ultra_yearly: 15999,
      },
    })
    expect(config.devClock).toBe(false)
    expect(configFromEnv({ ...base, ENABLE_DEV_CLOCK: 'true' }).devClock).toBe(true)
    expect(() => configFromEnv({ ...base, BILLING_PROVIDER: 'stripe' })).toThrow(/BILLING_PROVIDER/)
  })
})
