import { ChevronDownIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { CapoIcon } from '@/ui/icons'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { PopoverContent, PopoverTitle } from '@/ui/popover-content'
import { LevelToggle, levelLabel } from './level-toggle'
import { usePractice } from './practice-context'

// Level and capo (12 §2), at the end of the key row under the tab and of the strip over the
// other papers: one quiet button names the level (and the capo when one is set); the level toggle
// and, for guitar, the capo field open in a popover. Bass and drums have levels but no capo.
// Stage keeps the chrome out.
export function ScoreTools({ capo }: { capo: boolean }) {
  const { options, data } = usePractice()
  const title = capo ? m['practice.level_and_capo']() : m['practice.level']()
  const summary = [
    levelLabel(options.level, data.instrument),
    options.capo > 0 ? m['practice.capo_fret']({ fret: String(options.capo) }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            data-recede
            variant="quiet"
            size="sm"
            className="ml-auto shrink-0 in-data-[appearance=stage]:hidden"
            aria-label={`${title}: ${summary}`}
          />
        }
      >
        {capo && <CapoIcon aria-hidden />}
        {summary}
        <ChevronDownIcon aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto gap-4">
        <PopoverTitle>{title}</PopoverTitle>
        <LevelToggle capo={capo} />
      </PopoverContent>
    </Popover>
  )
}
