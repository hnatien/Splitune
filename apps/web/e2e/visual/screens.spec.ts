import { expect, test } from '@playwright/test'
import { openStory } from './story'

// The visual matrix of 28 §4 (~48 images per engine): key screens × appearances × viewports,
// each a Screens/ story with fixture data. The clock is fixed so relative dates, renewal dates
// and the evening Stage hint never change between runs.

type Appearance = 'light' | 'dark' | 'stage'
type Viewport = 'phone' | 'tablet' | 'desktop'

const VIEWPORTS: Record<Viewport, Parameters<typeof test.use>[0]> = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  tablet: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false },
}
const ALL: Viewport[] = ['phone', 'tablet', 'desktop']

const MATRIX: { name: string; story: string; appearances: Appearance[]; viewports: Viewport[] }[] =
  [
    {
      name: 'home',
      story: 'screens-home--signed-out',
      appearances: ['light', 'dark'],
      viewports: ALL,
    },
    {
      name: 'library',
      story: 'screens-library--populated',
      appearances: ['light', 'dark'],
      viewports: ALL,
    },
    {
      name: 'import-file',
      story: 'screens-import--file-selected',
      appearances: ['light', 'dark'],
      viewports: ALL,
    },
    // Tab ready, loop on bars 5–6, the fixture's low-confidence notes outlined and marked "?".
    {
      name: 'practice',
      story: 'screens-practice--loop-active',
      appearances: ['light', 'dark', 'stage'],
      viewports: ALL,
    },
    // A song whose part has no notation: the chord strip over the chord sheet. (The row keeps the
    // name it had when this was the "tab pending" state of the progressive screen, before s51.)
    {
      name: 'practice-tab-pending',
      story: 'screens-practice--chords',
      appearances: ['light'],
      viewports: ['tablet'],
    },
    {
      name: 'practice-stems-expired',
      story: 'screens-practice--stems-expired',
      appearances: ['light'],
      viewports: ['tablet'],
    },
    // A song arrives (27 §3.7.3): a song-level analysis still running, nothing to play. The
    // lanes in each of their states: ready, being transcribed, waiting, and not in the song.
    {
      name: 'practice-waiting',
      story: 'screens-practice-parts--waiting-writing',
      appearances: ['light', 'dark'],
      viewports: ALL,
    },
    // The part picker a song opens on the first time (27 §3.7.8).
    {
      name: 'practice-part-picker',
      story: 'screens-practice-parts--choose',
      appearances: ['light', 'dark'],
      viewports: ALL,
    },
    // The part switcher's menu open (27 §3.7.7); phones have the parts in the ⋯ panel.
    {
      name: 'practice-part-menu',
      story: 'screens-practice-parts--menu',
      appearances: ['light', 'dark'],
      viewports: ['tablet', 'desktop'],
    },
    {
      name: 'practice-parts-phone',
      story: 'screens-practice-parts--phone',
      appearances: ['light', 'dark'],
      viewports: ['phone'],
    },
    {
      name: 'mock-checkout',
      story: 'screens-billing--checkout',
      appearances: ['light'],
      viewports: ['phone', 'desktop'],
    },
    {
      name: 'settings-display',
      story: 'screens-settings--display',
      appearances: ['light'],
      viewports: ['phone', 'desktop'],
    },
    {
      name: 'settings-privacy',
      story: 'screens-settings--privacy',
      appearances: ['light'],
      viewports: ['phone', 'desktop'],
    },
    {
      name: 'account-deleted',
      story: 'screens-system--account-was-deleted',
      appearances: ['light'],
      viewports: ['phone'],
    },
  ]

for (const row of MATRIX) {
  for (const viewport of row.viewports) {
    test.describe(`${row.name} @ ${viewport}`, () => {
      test.use(VIEWPORTS[viewport])
      for (const appearance of row.appearances) {
        test(appearance, async ({ page }) => {
          await openStory(page, row.story, `appearance:${appearance}`)
          await expect(page).toHaveScreenshot(`${row.name}--${viewport}--${appearance}.png`)
        })
      }
    })
  }
}
