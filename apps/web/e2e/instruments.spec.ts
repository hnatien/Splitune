import { expect, type Page, test } from '@playwright/test'
import { collectErrors, projectContext, signIn, wav } from './helpers'

// Every instrument end to end (W6): one song, analysed once by the mock workers (the fixtures of
// packages/contracts give guitar, bass and piano the riff, drums their hits and vocals a sung
// line with its measured curve), opens each part on its own notation; every view of the part
// shows, the level changes what is written, and a part with nothing to write out ("Something
// else") opens on the chords.

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]
let phone = false

const VIEWS = {
  Guitar: { Tab: 'Tab', Notes: 'Notes', Chords: 'Chord sheet' },
  Bass: { Tab: 'Tab', Notes: 'Notes', Chords: 'Chord sheet' },
  Piano: { Notes: 'Notes', Staff: 'Staff', Chart: 'Chord chart' },
  Drums: { Grid: 'Grid', Staff: 'Staff', Chords: 'Chord sheet' },
  Vocals: { Melody: 'Melody', Chords: 'Chord sheet' },
} as const
type Part = keyof typeof VIEWS
// The view a part opens on (the first key above): its recommended one.
const first = (part: Part) => Object.keys(VIEWS[part])[0] as string

const viewGroup = () => page.getByRole('group', { name: 'View' })
// A phone shows the chords one at a time (the glance view) where a wider screen has the sheet
// or the piano's chart.
const region = (name: string) =>
  page.getByRole('region', {
    name: phone && (name === 'Chord sheet' || name === 'Chord chart') ? 'Current chord' : name,
    exact: true,
  })

async function upload(name: string, seconds: number) {
  await page.goto('/import')
  await page.getByRole('tab', { name: 'File' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name, mimeType: 'audio/wav', buffer: wav(seconds) })
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 90_000,
  })
}

async function choosePart(from: Part, to: Part) {
  if (phone) {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page
      .getByRole('radiogroup', { name: 'Parts in this song' })
      .getByRole('radio', { name: new RegExp(`^${to}`) })
      .click()
    await page.keyboard.press('Escape')
  } else {
    await page.getByRole('button', { name: `Part: ${from}` }).click()
    await page.getByRole('menuitemradio', { name: new RegExp(`^${to}`) }).click()
    await expect(page.getByRole('button', { name: `Part: ${to}` })).toBeVisible()
  }
  await expect(viewGroup().getByRole('button', { name: first(to), exact: true })).toBeVisible({
    timeout: 30_000,
  })
}

async function showView(part: Part, view: string) {
  await viewGroup().getByRole('button', { name: view, exact: true }).click()
  await expect(viewGroup().getByRole('button', { name: view, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(region((VIEWS[part] as Record<string, string>)[view] as string)).toBeVisible({
    timeout: 30_000,
  })
}

/** Chooses a level in the popover the level button opens, and closes it. */
async function chooseLevel(button: RegExp, level: string) {
  await page.getByRole('button', { name: button }).click()
  await page.getByRole('group', { name: 'Level' }).getByRole('button', { name: level }).click()
  await page.keyboard.press('Escape')
}

test.beforeAll(async ({ browser }, info) => {
  const { viewport, isMobile } = info.project.use
  phone = Boolean(isMobile) && Math.min(viewport?.width ?? 0, viewport?.height ?? 0) <= 640
  const context = await projectContext(browser, {
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  page = await context.newPage()
  await signIn(page, 'instruments')
  errors = collectErrors(page)
  await upload('Every part.wav', 20)
})

test.afterAll(async () => {
  await page?.context().close()
})

test('each part opens on its own notation and shows every one of its views', async () => {
  let on: Part = 'Guitar'
  for (const part of Object.keys(VIEWS) as Part[]) {
    if (part !== on) await choosePart(on, part)
    on = part
    const views = Object.keys(VIEWS[part])
    // The part's views and no other part's, whatever order the strip puts them in.
    await expect
      .poll(async () => (await viewGroup().getByRole('button').allInnerTexts()).sort())
      .toEqual([...views].sort())
    // It opens on its notation, not on the chords.
    await expect(
      viewGroup().getByRole('button', { name: first(part), exact: true }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(region(VIEWS[part][first(part) as keyof (typeof VIEWS)[Part]])).toBeVisible({
      timeout: 30_000,
    })
    for (const view of [...views.slice(1), first(part)]) await showView(part, view)
  }
  // Vocals are left on screen: the melody draws the measured voice behind the fixture's 26 notes.
  const roll = page.locator('[data-slot=melody-roll]')
  await expect(roll).toHaveAttribute('data-curve', 'measured')
  await expect(roll).toHaveAttribute('data-notes', '26')
  expect(errors).toEqual([])
})

test('the level changes what each part has written out', async () => {
  test.skip(phone, 'phones leave the level control out of the strip')
  // Vocals: Simplified folds each phrase's ornament into the note it leads to and joins the
  // same-pitch note that then touches it (26 notes become 22); Chords only keeps the page and its
  // measured voice, without notes.
  const roll = page.locator('[data-slot=melody-roll]')
  await chooseLevel(/^Level: As sung$/, 'Simplified')
  await expect(roll).toHaveAttribute('data-notes', '22')
  await chooseLevel(/^Level: Simplified$/, 'Chords only')
  await expect(roll).toHaveAttribute('data-notes', '0')
  await expect(roll).toHaveAttribute('data-curve', 'measured')
  await chooseLevel(/^Level: Chords only$/, 'As sung')
  await expect(roll).toHaveAttribute('data-notes', '26')
  // The chord sheet has no level for a voice.
  await showView('Vocals', 'Chords')
  await expect(page.getByRole('button', { name: /^Level: / })).toHaveCount(0)
  await showView('Vocals', 'Melody')

  await choosePart('Vocals', 'Drums')
  await chooseLevel(/^Level: As played$/, 'Main groove')
  await expect(page.getByRole('button', { name: 'Level: Main groove' })).toBeVisible()
  await expect(region('Grid')).toBeVisible()
  await chooseLevel(/^Level: Main groove$/, 'As played')

  await choosePart('Drums', 'Piano')
  const keys = page.locator('[data-slot=piano-roll]')
  await expect(keys).toBeVisible()
  await chooseLevel(/^Piano options: /, 'Simple (triads)')
  await expect(
    page.getByRole('button', { name: /^Piano options: .*Simple \(triads\)/ }),
  ).toBeVisible()
  await chooseLevel(/^Piano options: /, 'As played')

  await choosePart('Piano', 'Bass')
  await chooseLevel(/^Level: As played$/, 'Root notes')
  await expect(page.getByRole('button', { name: 'Level: Root notes' })).toBeVisible()
  await expect(region('Tab')).toBeVisible()
  await chooseLevel(/^Level: Root notes$/, 'As played')

  await choosePart('Bass', 'Guitar')
  await chooseLevel(/^Level and capo: As played$/, 'Chords only')
  // Chords only stays on the tab: the song's chords written as shapes to strum.
  await expect(page.getByRole('button', { name: 'Level and capo: Chords only' })).toBeVisible()
  await expect(region('Tab')).toBeVisible()
  await expect(region('Tab').getByRole('button', { name: /^Bar 1: Am; notes / })).toBeVisible()
  await chooseLevel(/^Level and capo: Chords only$/, 'As played')
  await expect(page.getByRole('button', { name: 'Level and capo: As played' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a part with nothing to write out opens on the chords', async () => {
  // "Something else" has a stem and no notes stage: its song is the chord sheet, with no view to
  // switch to.
  const saved = await page.request.patch('/v1/me', {
    data: { primary_instrument: 'other' },
    headers: { 'x-splitune-csrf': '1' },
  })
  expect(saved.ok()).toBe(true)
  await upload('Something else.wav', 21)
  await expect(region('Chord sheet')).toBeVisible({ timeout: 30_000 })
  await expect(viewGroup()).toHaveCount(0)
  for (const name of ['Tab', 'Notes', 'Grid', 'Melody', 'Staff']) {
    await expect(region(name)).toHaveCount(0)
  }
  expect(errors).toEqual([])
})
