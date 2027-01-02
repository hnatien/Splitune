import { m } from '@/lib/i18n'

// What each version brought a player (27 §3.9), newest first. A release adds its entry with the
// version it raises (19 §1): changelog-content.test.ts fails while the app's version has none.

export type Release = {
  version: string
  /** The day it went live, as YYYY-MM-DD. */
  date: string
  intro: string
  changes: string[]
}

export const releases = (): Release[] => [
  {
    version: '1.1.0',
    date: '2027-01-02',
    intro: m['changelog.v1_1_0_intro'](),
    changes: [
      m['changelog.v1_1_0_pedal'](),
      m['changelog.v1_1_0_display'](),
      m['changelog.v1_1_0_feedback'](),
      m['changelog.v1_1_0_changelog'](),
    ],
  },
  {
    version: '1.0.0',
    date: '2027-01-02',
    intro: m['changelog.v1_0_0_intro'](),
    changes: [
      m['changelog.v1_0_0_add'](),
      m['changelog.v1_0_0_parts'](),
      m['changelog.v1_0_0_practice'](),
      m['changelog.v1_0_0_unsure'](),
      m['changelog.v1_0_0_pedal'](),
      m['changelog.v1_0_0_examples'](),
    ],
  },
]
