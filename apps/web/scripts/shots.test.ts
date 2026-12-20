import { describe, expect, it } from 'vitest'
import { pickStories, storyFilesFor } from './shots.mjs'

const entry = (id: string, importPath: string, type = 'story') => ({ id, importPath, type })
const ENTRIES = [
  entry('screens-home--phone', './app/features/marketing/home.stories.tsx'),
  entry('screens-home--tablet', './app/features/marketing/home.stories.tsx'),
  entry('screens-settings--display', './app/features/settings/settings.stories.tsx'),
  entry('screens-settings--docs', './app/features/settings/settings.stories.tsx', 'docs'),
]

describe('pickStories', () => {
  it('picks the stories of the files under a path', () => {
    expect(pickStories(ENTRIES, ['app/features/settings']).map((s) => s.id)).toEqual([
      'screens-settings--display',
    ])
  })

  it('picks the stories of one story file', () => {
    const ids = pickStories(ENTRIES, ['app/features/marketing/home.stories.tsx']).map((s) => s.id)
    expect(ids).toEqual(['screens-home--phone', 'screens-home--tablet'])
  })

  it('picks stories whose id contains a text that is not a path', () => {
    expect(pickStories(ENTRIES, ['home--tab']).map((s) => s.id)).toEqual(['screens-home--tablet'])
  })

  it('picks nothing for a path no story file is under', () => {
    expect(pickStories(ENTRIES, ['app/features/billing'])).toEqual([])
  })
})

describe('storyFilesFor', () => {
  const STORY_FILES = [
    'app/features/marketing/home.stories.tsx',
    'app/features/marketing/pages.stories.tsx',
    'app/features/settings/settings.stories.tsx',
  ]

  it('takes a changed story file and every story file beside a changed source file', () => {
    expect(
      storyFilesFor(
        ['app/features/marketing/home.tsx', 'app/features/settings/settings.stories.tsx'],
        STORY_FILES,
      ),
    ).toEqual([
      'app/features/marketing/home.stories.tsx',
      'app/features/marketing/pages.stories.tsx',
      'app/features/settings/settings.stories.tsx',
    ])
  })

  it('ignores files outside the app and Storybook', () => {
    expect(
      storyFilesFor(['../api/src/routes/billing.ts', 'scripts/shots.mjs'], STORY_FILES),
    ).toEqual([])
  })
})
