import { expect, type Page, test } from '@playwright/test'
import { collectErrors, expectAccessible, passQuestion, signIn, wav } from './helpers'

// Step 12 acceptance (prompt 12): the practice screen with the mock-mode artefacts (the contracts'
// 8-bar Am–F–C–G fixture at 100 BPM) and the real audio engine, on the desktop engines and the
// iPad (touch: the panel is a sheet). A window at a phone's width gets the phone layout (layout.ts),
// so the glance view is checked there. Timings are `perf`'s (docs/research/e2e-audit.md).

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]
let songUrl = ''
let desktop = true // a fine pointer

const transport = () => page.getByRole('toolbar', { name: 'Playback' })
// While a loop is being chosen, the transport says what to tap next.
const loopArmed = () => page.locator('[data-slot=loop-range]')
// The loop's badge on the music names its bars, "Loop · bars 3–4" (27 §3.7.1); the transport's
// Loop says only whether it is on.
const loopRange = () => page.locator('[data-slot=loop-badge]').first()
const speedReadout = () => page.getByRole('button', { name: /^Speed: / })
// The transport's Mix button opens the Mix drawer, and closes it from there. Its name carries the
// mix it holds ("Mix: Your part loud"), or "Mix" alone before the stems are in.
const mixControl = () => transport().getByRole('button', { name: /^Mix(: |$)/ })

async function openMix() {
  await mixControl().click()
  await expect(page.getByRole('tab', { name: /^Mix/ })).toHaveAttribute('aria-selected', 'true')
}
// The Fix page's inspector on every layout: beside the music from 1024 px, a sheet below that.
const editorScope = () => page.locator('[data-slot=inspector][data-mode=fix]')
// From the keyboard on every layout (restart, then E opens the Fix page on the playing bar, 12 §8):
// the tab carries its chord names over the staff, so there is no strip of chords to tap.
async function editChord() {
  await page.locator('#main').focus()
  await page.keyboard.press('PageUp')
  await page.keyboard.press('e')
  await expect(page).toHaveURL(/\/edit\?/)
  await expect(editorScope()).toBeVisible({ timeout: 60_000 })
}
// Esc on the Fix page goes back to the Practice entry that opened it (12 §4).
async function leaveFix() {
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL((url) => url.pathname === songUrl)
  await ready()
}
// Editor note buttons: "A2 · string 5, fret 0" (a low-confidence one adds a hidden "?").
const NOTE = /· string \d, fret \d+$/
const noteName = async (locator: import('@playwright/test').Locator) =>
  (await locator.innerText()).replace(/\s*\?$/, '').trim()

test.beforeAll(async ({ browser }, info) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = info.project.use
  desktop = !hasTouch
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    // These journeys hold and rewrite requests with page.route, which never sees what a service
    // worker fetches; the PWA has its own test (pwa.spec.ts).
    serviceWorkers: 'block',
    ...(viewport ? { viewport } : {}),
    ...(userAgent ? { userAgent } : {}),
    ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    ...(isMobile !== undefined ? { isMobile } : {}),
    ...(hasTouch !== undefined ? { hasTouch } : {}),
    ...(baseURL ? { baseURL } : {}),
  })
  page = await context.newPage()
  await signIn(page, 'practice')
  // From here on: the sign-in helper waits out the shared per-IP limit (429s it handles).
  errors = collectErrors(page)
})

test.afterAll(async () => {
  await page.context().close()
})

/** Every artefact is in, the stems are decoded and the engine can start. */
async function ready() {
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 90_000,
  })
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 60_000,
  })
  await expect(mixControl()).toBeEnabled()
}

test('a song waits for its analysis, then opens in practice', { tag: '@smoke' }, async () => {
  await page.goto('/import')
  await page.getByRole('tab', { name: 'File' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Practice riff.wav', mimeType: 'audio/wav', buffer: wav(20) })
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  songUrl = new URL(page.url()).pathname
  // The waiting screen holds the route until the analysis has finished (29 §6; the Waiting*
  // stories in parts.stories.tsx check what it leaves out), then the practice screen opens complete.
  await expect(page.locator('[data-slot=waiting-screen]')).toBeVisible()
  await ready()
  expect(errors).toEqual([])
})

test(
  'play, loop bars 3–4 with a count-in, 70 %, felt clean by keyboard, mix and edits persist',
  { tag: '@smoke' },
  async ({ browserName }, info) => {
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()

    // Tap bar A, then bar B (single pointer, WCAG 2.5.7).
    await page.locator('[data-slot=bar-target][data-bar="2"]').first().click()
    await expect(loopArmed()).toHaveText(/tap the last bar/)
    await page.locator('[data-slot=bar-target][data-bar="3"]').first().click()
    await expect(loopRange()).toHaveText(/^Loop · bars 3–4/)

    // Keyboard only from here: pause, slow to 70 %, play again from the loop with the count-in.
    await page.locator('#main').focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    // ↓ never changes speed (12 §8): before a pedal is set up it asks for one.
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('[data-slot=pedal-hud]')).toContainText('Pedal detected? Set it up')
    await expect(speedReadout()).toHaveAccessibleName(/^Speed: 100\s%/)
    // Speed is , and . (5 %; Shift 1 %).
    for (let i = 0; i < 6; i++) await page.keyboard.press(',')
    await expect(speedReadout()).toHaveAccessibleName(/70\s%/)
    await page.keyboard.press('Space')
    await expect(page.locator('[data-slot=count-in]')).toBeVisible()
    await expect(page.locator('[data-slot=count-in]')).toBeHidden({ timeout: 10_000 })
    // Bars 3–4 last 4.8 s at 100 %, 6.9 s at 70 %: then the transport asks how the pass went.
    await expect(passQuestion(page, 1)).toHaveAccessibleName(/^Pass 1 at 70\s%/, {
      timeout: 20_000,
    })

    const synced = page.waitForResponse(
      (r) => r.url().includes('/v1/practice/sync') && r.request().method() === 'POST' && r.ok(),
    )
    await page.keyboard.press('c')
    await expect(page.getByText('Key C · Felt clean').first()).toBeVisible()
    await synced
    await page.keyboard.press('Space')

    // Mix: the Minus-one preset (27 §3.7.4).
    await openMix()
    await page.getByRole('radio', { name: /^Minus-one/ }).click()
    await expect(page.getByRole('radio', { name: /^Minus-one/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await page.keyboard.press('Escape')

    // Edit a chord (typed) and a note (fret +1) on the Fix page, and report one as wrong.
    const corrections = page.waitForResponse(
      (r) => /\/v1\/artefacts\/.+\/corrections/.test(r.url()) && r.request().method() === 'POST',
    )
    await editChord()
    const editor = editorScope()
    await expect(editor.getByLabel('Type a chord')).toBeVisible()
    await editor.getByLabel('Type a chord').fill('Dm')
    await editor.getByLabel('Type a chord').press('Enter')
    await expect(page.getByText('Edit saved').first()).toBeVisible()
    expect((await corrections).ok()).toBe(true)
    // The bar's notes are a list closed by default (brief §7): the music is the picker.
    await editor.getByText(/^All \d+ notes? in this bar$/).click()
    await editor.getByRole('button', { name: NOTE }).first().click()
    const selected = editor.getByRole('button', { name: NOTE, pressed: true })
    const before = await noteName(selected)
    await editor.getByRole('button', { name: 'Fret up' }).click()
    await expect(selected).not.toHaveText(before)
    await editor.getByRole('button', { name: 'Report wrong' }).first().click()
    await expect(page.getByText('Thanks — this helps').first()).toBeVisible()
    const edited = await noteName(selected)
    await leaveFix()
    // Back on Practice as it was left: the loop and the speed.
    await expect(loopRange()).toHaveText(/^Loop · bars 3–4/)
    await expect(speedReadout()).toHaveAccessibleName(/70\s%/)
    // The chord sheet (Chords) shows the edit; then back to the tab.
    const view = page.getByRole('group', { name: 'View' })
    await view.getByRole('button', { name: 'Chords' }).click()
    await expect(page.locator('[data-slot=sheet-chord]', { hasText: /^Dm/ }).first()).toBeVisible()
    await view.getByRole('button', { name: 'Tab' }).click()

    // Resume state is a debounced PATCH of the whole player_state.
    const songId = songUrl.split('/')[2] ?? ''
    await expect
      .poll(
        async () => {
          const song = (await (await page.request.get(`/v1/songs/${songId}`)).json()) as {
            player_state: { speed_pct?: number; selected_loop_id?: string | null; mix?: object }
          }
          return [
            song.player_state.speed_pct,
            Boolean(song.player_state.selected_loop_id),
            JSON.stringify(song.player_state.mix ?? {}).includes('"muted":true'),
          ]
        },
        { timeout: 10_000 },
      )
      .toEqual([70, true, true])
    await page.reload()
    await ready()
    await expect(loopRange()).toHaveText(/^Loop · bars 3–4/)
    await expect(speedReadout()).toHaveAccessibleName(/70\s%/)
    await openMix()
    await expect(page.getByRole('radio', { name: /^Minus-one/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await page.keyboard.press('Escape')
    await editChord()
    await editorScope()
      .getByText(/^All \d+ notes? in this bar$/)
      .click()
    await expect(editorScope().getByRole('button', { name: edited })).toBeVisible()
    await leaveFix()

    // report_wrong is stored with the chord artefact's overlay.
    const detail = (await (await page.request.get(`/v1/songs/${songId}`)).json()) as {
      artefacts: { id: string; kind: string }[]
    }
    const ops = await Promise.all(
      detail.artefacts
        .filter((a) => a.kind === 'chords' || a.kind.startsWith('notes.'))
        .map(async (a) => {
          const body = (await (
            await page.request.get(`/v1/artefacts/${a.id}/corrections`)
          ).json()) as {
            ops: { op: { op: string } }[]
          }
          return body.ops.map((o) => o.op.op)
        }),
    )
    expect(ops.flat()).toEqual(expect.arrayContaining(['set_chord', 'set_note', 'report_wrong']))
    info.annotations.push({
      type: `stored ops (${browserName})`,
      description: ops.flat().join(', '),
    })
  },
)

test("guitar's Notes follow the clock and go back to the tab", async () => {
  const view = page.getByRole('group', { name: 'View' })
  await view.getByRole('button', { name: 'Notes' }).click()
  const notes = page.getByRole('region', { name: 'Notes', exact: true })
  await expect(notes).toBeVisible({ timeout: 30_000 })
  // The lanes are a canvas hidden from screen readers; the neck says what sounds.
  await expect(notes.locator('[data-slot=guitar-roll]')).toHaveAttribute('aria-hidden', 'true')
  const neck = notes.locator('[data-slot=fretboard-diagram]')
  await expect(neck).toHaveAttribute('aria-label', /^(Bar \d+|Pickup): /)
  const before = await neck.getAttribute('aria-label')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(neck).not.toHaveAttribute('aria-label', before ?? '', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await view.getByRole('button', { name: 'Tab' }).click()
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 30_000,
  })
})

test('the practice screen is accessible', async () => {
  await expectAccessible(page)
})

test('the old ?tab=fix lands on the Fix page, where a chord and a note edit persist', async () => {
  // The Fix page is its own address (27 §3.8); Practice's old ?tab=fix sends every device there.
  await page.goto(`${songUrl}?tab=fix`)
  await expect(page).toHaveURL((url) => url.pathname === songUrl.replace(/\/practice$/, '/edit'))
  if (test.info().project.use.hasTouch) {
    // Editing in the sheet is covered above. The tab loads before the next test navigates
    // (WebKit reports cancelled worker and font loads as errors).
    await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
      timeout: 60_000,
    })
    return
  }
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 60_000,
  })
  const firstNote = page.locator('[data-slot=note-target]').first()
  await firstNote.click()
  const inspector = page.getByRole('complementary', { name: 'Bar and note details' })
  await inspector.getByText(/^All \d+ notes? in this bar$/).click()
  const note = inspector.getByRole('button', { name: NOTE, pressed: true })
  const before = await noteName(note)
  await inspector.getByRole('button', { name: 'Fret up' }).click()
  await expect(note).not.toHaveText(before)
  const after = await noteName(note)
  await inspector.getByLabel('Type a chord').fill('Am7')
  const saved = page.waitForResponse(
    (r) => /\/corrections$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST',
  )
  await inspector.getByLabel('Type a chord').press('Enter')
  await saved
  await expect(inspector.getByRole('heading', { name: 'Your edits' })).toBeVisible()
  await expectAccessible(page)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 60_000,
  })
  await page.locator('[data-slot=note-target]').first().click()
  const reloaded = page.getByRole('complementary', { name: 'Bar and note details' })
  await reloaded.getByText(/^All \d+ notes? in this bar$/).click()
  await expect(reloaded.getByRole('button', { name: after })).toBeVisible()
  await expect(page.getByText('Am7').first()).toBeVisible()
})

test("at a phone's width the glance view follows the music", async () => {
  // The editor test above may have left the editor; the stored view is the tab.
  test.skip(!desktop, 'a fine pointer at a phone width; an iPad never gets that narrow')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`${songUrl}?view=tab`)
  await ready()
  // A phone's top bar holds the part and the view as one control; the View tabs are in its sheet,
  // which closes on a choice (27 §3.7.7).
  const pickView = async (name: string) => {
    await page.getByRole('button', { name: /^Part and view: / }).click()
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name }).click()
    await expect(page.getByRole('dialog', { name: 'Part and view' })).toBeHidden()
  }
  await pickView('Chords')
  const glance = page.getByRole('region', { name: 'Current chord', exact: true })
  await expect(glance).toBeVisible()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(glance.getByText(/^Now · bar \d+\.\d$/)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await pickView('Tab')
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 30_000,
  })
  await expectAccessible(page)
  const size = test.info().project.use.viewport
  if (size) await page.setViewportSize(size)
})

// The part on screen rides the debounced resume PATCH with the player state (29 §6); the switch
// itself (loop, speed, no audio asked for) is the `Switching` story's.
test('the song opens next time on the part it was left on', async () => {
  await page.goto(songUrl)
  await ready()
  const part = (name: string) => page.getByRole('button', { name: `Part: ${name}` })
  const saved = (instrument: string) =>
    page.waitForRequest(
      (request) =>
        request.method() === 'PATCH' &&
        /\/v1\/songs\/[0-9a-f-]+$/.test(new URL(request.url()).pathname) &&
        (request.postDataJSON() as { instrument?: string } | null)?.instrument === instrument,
    )
  const choose = async (from: string, to: string) => {
    const patched = saved(to.toLowerCase())
    await part(from).click()
    await page.getByRole('menuitemradio', { name: new RegExp(`^${to}`) }).click()
    await expect(part(to)).toBeVisible()
    await patched
  }
  await choose('Guitar', 'Bass')
  await page.reload()
  await ready()
  await expect(part('Bass')).toBeVisible()
  await choose('Bass', 'Guitar')
})

// ⌘K / Ctrl K, typed into where it opens, loops bars (12 §8): a signed-in song only (a visitor's
// example has no palette).
test('the command palette loops typed bars', async () => {
  test.skip(!desktop, 'a keyboard shortcut')
  await page.goto(songUrl)
  await ready()
  await page.locator('#main').focus()
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog')
  await expect(palette).toBeVisible()
  await page.keyboard.type('loop 3-4')
  await expect(palette.getByText('Loop bars 3–4')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(palette).toBeHidden()
  await expect(loopRange()).toHaveText(/^Loop · bars 3–4/)
})

test('no console errors', { tag: '@smoke' }, async () => {
  expect(errors).toEqual([])
})
