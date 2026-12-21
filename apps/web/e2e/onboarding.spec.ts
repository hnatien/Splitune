import { expect, type Page, test } from '@playwright/test'
import { E2E_EXAMPLE } from './global-setup'
import {
  collectErrors,
  E2E_PASSWORD,
  e2eUsername,
  expectAccessible,
  expectNoHorizontalScroll,
  passQuestion,
  submitPastRateLimit,
} from './helpers'

// Step 13 acceptance (prompt 13; 27 §3.3): a fresh browser reaches a slowed loop of an isolated
// part from Home's "Try an example song" without signing in, in two scripted steps (three where the
// browser holds the sound back): the press, then Start practising on /start, which picks the song
// for the answers. On a phone-sized viewport in Chromium,
// WebKit and Firefox (desktop Chromium and WebKit too); then signing in from "Save your progress?"
// keeps the loop and the pass. The example is the one global-setup built through
// `pnpm examples:build` with the mock-mode workers (the contracts' 8-bar fixture at 100 BPM).
// Time to the first slowed loop is attached to the results.

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]
let looped: { bars: string; ms: number }

const PHONE = { width: 390, height: 844 }
// The loop's badge on the music names its bars, "Loop · bars 3–4" (27 §3.7.1); the transport's
// Loop says only whether it is on.
const loopRange = () => page.locator('[data-slot=loop-badge]').first()

test.beforeAll(async ({ browser, browserName }, info) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = info.project.use
  // Firefox has no device emulation: its run is the phone viewport alone.
  const firefox = browserName === 'firefox'
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    ...(firefox ? { viewport: PHONE } : viewport ? { viewport } : {}),
    ...(userAgent && !firefox ? { userAgent } : {}),
    ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    ...(isMobile !== undefined ? { isMobile } : {}),
    ...(hasTouch !== undefined ? { hasTouch } : {}),
    ...(baseURL ? { baseURL } : {}),
  })
  page = await context.newPage()
  errors = collectErrors(page)
})

test.afterAll(async () => {
  await page.context().close()
})

test('a fresh visitor reaches a slowed loop of their part without signing in', async () => {
  const info = test.info()
  const started = Date.now()
  // 1. Land on Home and press "Try an example song": /start has the answers already given
  // (guitar, just started) and the one song they pick, in one screen that does not scroll.
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Try an example song' }).first().click()
  await expect(page).toHaveURL(/\/start$/)
  const start = page.getByRole('button', { name: 'Start practising' })
  await expect(start).toBeVisible({ timeout: 30_000 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= document.documentElement.clientHeight,
    ),
  ).toBe(true)
  // 2. Start practising opens it on its loop at the starting speed, with the part loud.
  await start.click()
  await expect(page).toHaveURL(
    /\/songs\/[0-9a-f-]+\/practice\?(?=.*speed=70)(?=.*example=)(?=.*instrument=guitar)(?=.*played=just_started)/,
  )
  const guide = page.locator('[data-slot=onboarding-guide] [role=status]')
  // The press was the gesture, so the loop starts by itself (27 §3.3). A browser that still
  // holds the sound back gets "press Play" after a moment instead: one more step.
  await expect(guide).toHaveText(/ go round at 70\s%|Press Play or Space to start\.$/, {
    timeout: 90_000,
  })
  const steps = (await guide.innerText()).includes('Press Play') ? 3 : 2
  if (steps === 3) {
    // Chromium lets the press start the sound; it must not fall back.
    expect(info.project.name).not.toMatch(/chromium/i)
    await page.getByRole('button', { name: 'Play', exact: true }).click()
  }
  await expect(guide).toHaveText(/^Bars \d+–\d+ go round at 70\s%/)
  await expect(loopRange()).toHaveText(/^Loop · bars \d+–\d+/)
  await expectAccessible(page)
  await expectNoHorizontalScroll(page)
  const bars = (await loopRange().innerText()).match(/bars (\d+–\d+)/)?.[1] ?? ''
  // After the first pass the transport asks how it went, in the loop's place.
  await expect(passQuestion(page, 1)).toBeVisible({ timeout: 60_000 })
  looped = { bars, ms: Date.now() - started }
  info.annotations.push({
    type: 'time to first slowed loop',
    description: `${(looped.ms / 1000).toFixed(1)} s (${steps} scripted steps, bars ${bars} at 70 %)`,
  })
  console.log(
    `[${info.project.name}] time to first slowed loop: ${(looped.ms / 1000).toFixed(1)} s`,
  )
  expect(errors).toEqual([])
})

test('signing up from "Save your progress?" keeps the loop and the pass', async () => {
  // Mark the pass, then stop: saving is offered once playback has stopped (never mid-pass), in
  // the guide's strip; Save opens the sheet.
  await page.getByRole('button', { name: 'Felt clean' }).click()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.locator('[data-slot=onboarding-guide] [role=status]')).toHaveText(
    'Pass done. Save your loop and passes to an account?',
  )
  const sheet = page.getByRole('dialog', { name: 'Save your progress?' })
  await expect(sheet).toHaveCount(0)
  await page.getByRole('button', { name: 'Save progress' }).click()
  await expect(sheet).toBeVisible()
  await expectAccessible(page)
  await sheet.getByLabel('Username').fill(e2eUsername('onboarding'))
  await sheet.getByRole('textbox', { name: 'Password' }).fill(E2E_PASSWORD)
  await submitPastRateLimit(page, sheet.getByRole('button', { name: 'Create account' }))
  await expect(page).toHaveURL(/\/start\/saved/)
  await expect(page.getByRole('heading', { name: 'Your progress is saved' })).toBeVisible({
    timeout: 30_000,
  })
  await expectAccessible(page)

  const library = (await (await page.request.get('/v1/songs')).json()) as {
    items: { id: string; title: string; source_kind: string }[]
  }
  const song = library.items.find((s) => s.source_kind === 'example')
  expect(song?.title).toBe(E2E_EXAMPLE.title)
  const loops = (await (await page.request.get(`/v1/songs/${song?.id}/loops`)).json()) as {
    items: { start_bar: number; end_bar: number; best_clean_tempo_pct: number | null }[]
  }
  expect(loops.items.map((l) => `${l.start_bar + 1}–${l.end_bar + 1}`)).toEqual([looped.bars])
  expect(loops.items[0]?.best_clean_tempo_pct).toBe(70)
  const progress = (await (await page.request.get(`/v1/progress?song_id=${song?.id}`)).json()) as {
    clips: { attempts: { tempo_pct: number; outcome: string }[] }[]
  }
  expect(progress.clips[0]?.attempts).toEqual([
    expect.objectContaining({ tempo_pct: 70, outcome: 'clean' }),
  ])
  const me = (await (await page.request.get('/v1/me')).json()) as {
    primary_instrument: string
    level: string
  }
  expect(me).toMatchObject({ primary_instrument: 'guitar', level: 'just_started' })

  // The next step: a song of their own.
  await expect(page.getByRole('link', { name: 'Add song' })).toBeVisible()
  await page.getByRole('link', { name: 'Keep practising' }).click()
  await expect(page).toHaveURL(new RegExp(`/songs/${song?.id}/practice`))
  await expect(loopRange()).toHaveText(new RegExp(`^Loop · bars ${looped.bars}`), {
    timeout: 30_000,
  })
  expect(errors).toEqual([])
})
