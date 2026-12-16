import { expect, type Page, type Route, test } from '@playwright/test'
import { collectErrors, keepPartPicker, projectContext, signIn, wav } from './helpers'

// Step s51 (29 §6, §9), step 54 (27 §3.7.3, §3.7.8): until a song's analysis has finished its
// route is the waiting screen: the song and its progress, no practice region, and no request for
// a stem or the source audio. When the analysis has finished the learner chooses a part, once,
// and the practice screen opens on it, complete, without a reload. The mock workers finish within seconds, so the page is shown the analysis as still
// running (its last stage open, no artefacts) until the test lets the real answers through.

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]

test.beforeAll(async ({ browser }) => {
  const context = await projectContext(browser, { serviceWorkers: 'block' })
  page = await context.newPage()
  await signIn(page, 'waiting')
  await keepPartPicker(page)
  errors = collectErrors(page)
})

test.afterAll(async () => {
  await page?.context().close()
})

interface AnalysisBody {
  status: string
  stages: { finalize?: { status: string } }
  artefacts: unknown[]
}

test('a song shows only its progress until the analysis has finished, then asks for a part and opens once', async () => {
  let released = false
  const running = (analysis: AnalysisBody) => {
    analysis.status = 'running'
    analysis.stages.finalize = { status: 'running' }
    analysis.artefacts = []
  }
  const hold = async (route: Route) => {
    // Writes pass through, and so does everything once the analysis may be seen as finished.
    if (released || route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const body = (await response.json()) as AnalysisBody & {
      latest_analysis?: AnalysisBody | null
    }
    if (body.latest_analysis) {
      running(body.latest_analysis)
      body.artefacts = []
      body.status = 'analysing'
    } else if (body.stages) {
      running(body)
    }
    await route.fulfill({ response, json: body })
  }
  let eventId = 1_000_000
  await page.route(/\/v1\/songs\/[0-9a-f-]+$/, hold)
  await page.route(/\/v1\/analyses\/[0-9a-f-]+$/, hold)
  // The stream nudges the page to read the analysis again every 300 ms.
  await page.route(/\/v1\/analyses\/[0-9a-f-]+\/events$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: `retry: 300\nid: ${eventId++}\ndata: ${JSON.stringify({ type: 'stage.started', stage: 'finalize', at: new Date().toISOString() })}\n\n`,
    }),
  )
  const requests: string[] = []
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  const audio = () =>
    requests.filter((path) => /\/v1\/artefacts\/[^/]+\/url$|\/v1\/songs\/[^/]+\/media$/.test(path))

  await page.goto('/import')
  await page.getByRole('tab', { name: 'File' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Waiting riff.wav', mimeType: 'audio/wav', buffer: wav(20) })
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  const songId = new URL(page.url()).pathname.split('/')[2] ?? ''

  const waiting = page.locator('[data-slot=waiting-screen]')
  await expect(waiting.getByRole('heading', { level: 1, name: 'Waiting riff' })).toBeVisible()
  await expect(waiting.getByRole('progressbar')).toBeVisible({ timeout: 60_000 })
  await expect(waiting.getByRole('link', { name: 'Back to the library' })).toBeVisible()

  // The real analysis finishes behind the page's back (page.request is not routed).
  await expect
    .poll(
      async () => {
        const song = (await (await page.request.get(`/v1/songs/${songId}`)).json()) as {
          latest_analysis: { status: string } | null
        }
        return song.latest_analysis?.status
      },
      { timeout: 90_000 },
    )
    .toMatch(/^(done|partial)$/)

  // Still the waiting screen: nothing of practice in the DOM, and nothing to play asked for.
  await expect(waiting).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Playback' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'View' })).toHaveCount(0)
  await expect(
    page.locator('[data-slot=notation-placeholder], [data-slot=chord-sheet]'),
  ).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Song map' })).toHaveCount(0)
  expect(audio()).toEqual([])

  // The full editor is no way round it (27 §3.8): its route leads to the waiting screen too.
  await page.goto(`/songs/${songId}/edit`)
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  await expect(waiting.getByRole('heading', { level: 1, name: 'Waiting riff' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0)
  expect(audio()).toEqual([])
  await page.evaluate(() => {
    ;(window as unknown as { __waited?: boolean }).__waited = true
  })

  released = true
  // The parts the song has, the learner's own chosen already; still nothing of practice.
  const picker = page.locator('[data-slot=part-picker]')
  await expect(picker.getByRole('heading', { level: 2, name: 'Choose your part' })).toBeVisible({
    timeout: 90_000,
  })
  await expect(picker.getByRole('heading', { level: 1, name: 'Waiting riff' })).toBeVisible()
  expect(await picker.getByRole('radio').count()).toBeGreaterThan(1)
  await expect(picker.getByRole('radio', { name: 'Guitar' })).toBeChecked()
  await expect(page.getByRole('toolbar', { name: 'Playback' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0)
  await picker.getByRole('radio', { name: 'Bass' }).check()
  await picker.getByRole('button', { name: 'Practise bass' }).click()

  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 90_000,
  })
  await expect(picker).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 60_000,
  })
  await expect(waiting).toHaveCount(0)
  // The same document: the practice screen took the waiting screen's place without a reload.
  expect(await page.evaluate(() => (window as unknown as { __waited?: boolean }).__waited)).toBe(
    true,
  )
  expect(audio().length).toBeGreaterThan(0)
  await page.unrouteAll({ behavior: 'wait' })
  expect(errors).toEqual([])
})

test('a song that has been started opens on its part, with no wait and no question', async () => {
  await page.reload()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 90_000,
  })
  await expect(page.locator('[data-slot=waiting-screen], [data-slot=part-picker]')).toHaveCount(0)
  // The part chosen on the picker was saved with the song.
  const song = (await (
    await page.request.get(`/v1/songs/${new URL(page.url()).pathname.split('/')[2]}`)
  ).json()) as { instrument: string }
  expect(song.instrument).toBe('bass')
  expect(errors).toEqual([])
})
