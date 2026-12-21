import { useEffect, useRef } from 'react'
import type { InstrumentName } from '@/lib/instruments'
import type { FetchAudio } from './practice-context'
import { usePractice } from './practice-context'
import { PracticePage } from './practice-page'
import { enterFix, fixCommand } from './practice-store'

// The Fix page (27 §3.8, 12 §4): the practice screen's regions around the Fix inspector, on its own
// route. Everything here is this route's; Practice imports none of it (12 §10).

export interface FixSearch {
  part?: InstrumentName | undefined
  /** 1-based, as `?loop=` (27 §5.3); 0 is the pickup. */
  bar?: number | undefined
  end?: number | undefined
  note?: string | undefined
  chord?: string | undefined
  step?: 'next' | 'previous' | undefined
}

export function FixPage({
  songId,
  search,
  guest = false,
  fetchAudio,
}: {
  songId: string
  search: FixSearch
  guest?: boolean
  /** Stories' stand-in for the network (practice-context.tsx). */
  fetchAudio?: FetchAudio
}) {
  return (
    <PracticePage
      songId={songId}
      search={{}}
      guest={guest}
      fix={{ part: search.part }}
      {...(fetchAudio ? { fetchAudio } : {})}
    >
      <FixStart search={search} />
    </PracticePage>
  )
}

/** Where the page opens (27 §3.8): what was tapped, the bar E was pressed in, the spot J or K
 * asked for, else (fix-mode.tsx) the first spot of the queue. Taken once the screen is in. */
function FixStart({ search }: { search: FixSearch }) {
  const { resumed } = usePractice()
  const taken = useRef(false)
  useEffect(() => {
    if (!resumed || taken.current) return
    taken.current = true
    const { bar, end, note, chord, step } = search
    if (bar !== undefined && (note || chord || end !== undefined)) {
      enterFix({
        kind: 'bar',
        bar: bar - 1,
        ...(end !== undefined ? { endBar: end - 1 } : {}),
        ...(note ? { noteId: note } : {}),
        ...(chord ? { chordId: chord } : {}),
      })
    } else if (step) fixCommand({ kind: step })
    else if (bar !== undefined) fixCommand({ kind: 'bar', bar: bar - 1 })
  }, [resumed, search])
  return null
}
