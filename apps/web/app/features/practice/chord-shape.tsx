import { shapesFor } from '@splitune/music-core'
import { ChordDiagram } from '@splitune/notation'
import { useQuery } from '@tanstack/react-query'
import { m } from '@/lib/i18n'
import { meQuery } from '@/lib/session'
import { usePractice } from './practice-context'

// A chord's easiest guitar shape as a diagram (07 §6): for this capo and tuning, mirrored for
// left-handed players (12 §3). Loads on demand with the chord strip and the chord sheet, outside
// the route's JS budget (12 §10).
export function ChordShape({
  label,
  name,
  className,
}: {
  /** Harte label, e.g. "A:min7". */
  label: string
  /** Display name, e.g. "Am7". */
  name: string
  className: string
}) {
  const me = useQuery(meQuery)
  const { options, music } = usePractice()
  const tuningMidi = music?.tab?.tuningMidi
  const shape = shapesFor(label, {
    capo: options.capo,
    ...(tuningMidi ? { tuningMidi } : {}),
  })[0]
  if (!shape) return null
  return (
    <ChordDiagram
      className={className}
      frets={shape.frets}
      mirrored={me.data?.handedness === 'left'}
      label={m['editor.diagram']({ chord: name })}
    />
  )
}
