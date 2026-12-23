import { m } from '@/lib/i18n'
import { family } from '@/lib/stage-times'

export function stageLabel(stage: string): string {
  switch (family(stage)) {
    case 'url_import':
      return m['stage.url_import']()
    case 'decode':
      return m['stage.decode']()
    case 'beats':
      return m['stage.beats']()
    case 'separate':
      return m['stage.separate']()
    case 'stem_post':
      return m['stage.stem_post']()
    case 'chords':
      return m['stage.chords']()
    case 'notes':
    case 'f0':
      return m['stage.notes']()
    case 'finalize':
      return m['stage.finalize']()
    default:
      return m['stage.other']()
  }
}
