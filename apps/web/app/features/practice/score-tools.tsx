import { ChevronDownIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { CapoIcon } from '@/ui/icons'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { PopoverContent, PopoverTitle } from '@/ui/popover-content'
import { LevelToggle, levelLabel, scoreToolsTitle } from './level-toggle'
import { usePractice } from './practice-context'
import { useTuningSummary } from './tab-options'

// Level, capo, tuning and fingering (12 §2), beside the view switch: one text button that states its
// value. Drums and the melody have levels only. Stage keeps the chrome out.
export function ScoreTools({ capo, tuning }: { capo: boolean; tuning: boolean }) {
  const { options, data } = usePractice()
  const tuningSummary = useTuningSummary()
  const title = scoreToolsTitle({ capo, tuning })
  const summary = [
    levelLabel(options.level, data.instrument),
    options.capo > 0 ? m['practice.capo_fret']({ fret: String(options.capo) }) : '',
    tuningSummary,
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
            className="shrink-0 in-data-[appearance=stage]:hidden"
            aria-label={`${title}: ${summary}`}
          />
        }
      >
        {capo && <CapoIcon aria-hidden />}
        {summary}
        <ChevronDownIcon aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="center" className="w-auto gap-4">
        <PopoverTitle>{title}</PopoverTitle>
        <LevelToggle capo={capo} tuning={tuning} />
      </PopoverContent>
    </Popover>
  )
}
