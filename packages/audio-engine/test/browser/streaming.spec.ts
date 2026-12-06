// Streamed stems through the real AudioWorklet in each browser engine (docs/specs/11 §4): the
// same samples as whole stems across chunk boundaries, a loop wrap and a far seek, and a seek
// that has to wait for its chunks starting exactly on its target.
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'harness' in window)
})

test('streamed stems play what whole stems play, and wait for missing chunks', async ({ page }) => {
  const result = await page.evaluate(() => window.harness.streamMatches())
  test.skip('skipped' in result, 'skipped' in result ? result.skipped : '')
  if ('skipped' in result) return
  expect(result.differing, 'samples differing from whole stems').toBe(0)
  expect(result.wraps[0], 'loop wraps').toBeGreaterThanOrEqual(2)
  expect(result.wraps[1]).toBe(result.wraps[0])
  expect(result.started).toEqual([
    [10, 17],
    [10, 17],
    [10, 17],
  ])
  expect(result.waited).toEqual([false, false, true])
  // 8 s ahead of 17 s reaches the end (chunks 8–9), plus 2 s behind and the pinned loop (4–6).
  expect(result.resident, 'chunks resident per stem').toBeLessThanOrEqual(8)
})
