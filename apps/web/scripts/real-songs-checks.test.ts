import { describe, expect, it } from 'vitest'
import { KINDS, problemsOf } from './real-songs-checks.mjs'

const at = (s: number) => new Date(Date.UTC(2026, 0, 1) + s * 1000).toISOString()

function good() {
  const beats = Array.from({ length: 120 }, (_, i) => ({ t: i * 0.5, is_downbeat: i % 4 === 0 }))
  const docs: Record<string, unknown> = Object.fromEntries(
    KINDS.map((kind) => [kind, { notes: Array(60).fill({}) }]),
  )
  docs.beats = { beats }
  docs.chords = { segments: [{}] }
  docs['notes.drums'] = { hits: Array(200).fill({}) }
  return {
    analysis: {
      status: 'done',
      stages: { separate: { status: 'done', started_at: at(0), finished_at: at(30) } } as Record<
        string,
        Record<string, string>
      >,
    },
    instrument: 'guitar',
    duration: 60,
    docs,
    files: [{ stem: 'guitar', ok: true, bytes: 900_000 }],
    pageErrors: [] as string[],
    earlier: false,
  }
}

describe('problemsOf a real song', () => {
  it('has nothing to say about a good analysis', () => {
    expect(problemsOf(good())).toEqual([])
  })

  it('names a failed stage, a missing document and a short stem', () => {
    const song = good()
    song.analysis.stages['notes.bass'] = { status: 'failed', error_code: 'oom' }
    song.docs['notes.bass'] = null
    song.files = [{ stem: 'bass', ok: true, bytes: 200 }]
    expect(problemsOf(song)).toEqual([
      'notes.bass failed (oom)',
      'no notes.bass',
      'stem bass is missing or cut short',
    ])
  })

  it('accepts a part that is not in the song', () => {
    const song = good()
    song.analysis.stages['notes.bass'] = { status: 'skipped', error_code: 'part_absent' }
    song.docs['notes.bass'] = null
    expect(problemsOf(song)).toEqual([])
  })

  it("names a runaway part, and an empty one only when it is the learner's", () => {
    const song = good()
    song.docs['notes.bass'] = { notes: Array(6000).fill({}) }
    song.docs['notes.guitar'] = { notes: [] }
    song.docs['notes.vocals'] = { notes: [] }
    expect(problemsOf(song)).toEqual(['guitar: almost no notes', 'bass: 100.0 notes a second'])
  })

  it('names a song separated a second time', () => {
    expect(problemsOf({ ...good(), earlier: true })).toEqual([
      'separated again (30 s) although this file was analysed before',
    ])
  })
})
