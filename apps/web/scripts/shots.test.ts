import { describe, expect, it } from 'vitest'
import { MAX_FROM_CHANGED, pickStories, storyFilesFor, tooManyFromChanged } from './shots.mjs'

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

describe('tooManyFromChanged', () => {
  const stories = (count: number, importPath: string) =>
    Array.from({ length: count }, (_, i) => entry(`story-${importPath}-${i}`, importPath))

  it('lets up to the limit through', () => {
    expect(tooManyFromChanged(stories(MAX_FROM_CHANGED, './app/ui/button.stories.tsx'))).toBeNull()
  })

  it('refuses past the limit and counts the stories of each file', () => {
    const message = tooManyFromChanged([
      ...stories(MAX_FROM_CHANGED, './app/features/practice/practice.stories.tsx'),
      ...stories(3, './app/ui/button.stories.tsx'),
    ])
    expect(message).toContain(`${MAX_FROM_CHANGED + 3} stories`)
    expect(message).toContain(`${MAX_FROM_CHANGED}  app/features/practice/practice.stories.tsx`)
    expect(message).toContain('3  app/ui/button.stories.tsx')
    expect(message).toContain('--all')
  })
})
