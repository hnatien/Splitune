import { expect, type Page } from '@playwright/test'

// Opens a built story the way every visual row does: a fixed clock (relative dates, renewal dates
// and the evening hints never change between runs), the story rendered and its play function
// finished, network quiet, alphaTab's first glyphs drawn and the fonts loaded, scrolled to the top
// (a play function's click scrolls to its target, a pixel either way from run to run).
export const FIXED_NOW = new Date('2026-10-22T10:00:00Z')

/** Waits until the story's current render has finished (or errored) and returns which. */
async function settled(page: Page) {
  const phase = await page.waitForFunction(
    () => {
      const current = (
        window as unknown as { __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } } }
      ).__STORYBOOK_PREVIEW__?.currentRender?.phase
      return current === 'finished' || current === 'errored' ? current : false
    },
    null,
    { timeout: 60_000 },
  )
  return phase.jsonValue()
}

export async function openStory(page: Page, story: string, globals?: string) {
  await page.clock.setFixedTime(FIXED_NOW)
  await page.goto(`/iframe.html?id=${story}&viewMode=story${globals ? `&globals=${globals}` : ''}`)
  expect(await settled(page), `${story} rendered without errors`).toBe('finished')
  await page.waitForLoadState('networkidle')
  const score = page.locator('[data-slot=alphatab-view]')
  if (await score.isVisible()) await expect(score.locator('svg').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)))
  // Once more right before the shot: on CI, WebKit once shot Screens/Import's file-selected story
  // with an empty dialog after its play function had finished with the file shown (2026-12-07;
  // not reproduced in 48 local runs). If the story had rendered again since, that render is
  // waited for here and must finish too.
  expect(await settled(page), `${story} still rendered without errors`).toBe('finished')
}
