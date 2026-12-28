import { ChevronDownIcon, SearchIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { ChoiceRow, ChoiceRowGroup } from '@/ui/choice-row'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { SELECT_FACE, SELECT_ROW } from '@/ui/segment'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import { hasSwitcher, type PartList } from './model/parts'

// The part switcher (27 §3.7.7, 29 §6): the song's present parts in the top bar, beside the views
// they lead to. The trigger names the part being practised, with the instrument's mark as on the
// part picker (§3.7.8); the menu lists every part the same way, with a check on the current one and "Chords only" in words where a part opens on its chords, then one quiet
// line for the parts the song doesn't have. It looks as every select does (the owner's choice). An older song, analysed for one part, lists that part
// and offers to find the others. A song with one part and nothing to find shows no switcher.

const lower = (instrument: InstrumentName) => instrumentLabel(instrument).toLowerCase()
const either = (words: string[]) =>
  new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(words)

export interface PartSwitcherProps {
  list: PartList
  current: InstrumentName
  /** The key of "Next part", named to assistive tech. */
  shortcut?: string | undefined
  /** The other parts of an older song are being found. */
  finding?: boolean
  onChoose: (instrument: InstrumentName) => void
  onFindParts?: () => void
}

export function PartSwitcher({
  list,
  current,
  shortcut,
  finding = false,
  onChoose,
  onFindParts,
}: PartSwitcherProps) {
  // The list opens on the part being practised: first, and lit as if pointed at until the pointer
  // or a key goes to another (the owner's choice). It is the part at the time of opening, so the
  // rows hold still while the menu closes on a new one.
  const [lead, setLead] = useState(current)
  const leadItem = useRef<HTMLDivElement>(null)
  const opened = useRef(false)
  if (!hasSwitcher(list)) return null
  const entries = [
    ...list.parts.filter((entry) => entry.instrument === lead),
    ...list.parts.filter((entry) => entry.instrument !== lead),
  ]
  const part = instrumentLabel(current)
  const CurrentIcon = INSTRUMENT_ICON[current]
  return (
    <div data-slot="part-switcher" className="flex items-center gap-1.5">
      <DropdownMenu
        onOpenChange={(open) => {
          opened.current = open
          if (open) setLead(current)
        }}
      >
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={m['practice.part_named']({ part })}
              aria-keyshortcuts={shortcut}
              // One width for every part, so the bar holds still when the part changes.
              className={cn(SELECT_FACE, 'w-36 max-lg:w-32')}
            />
          }
        >
          <span className="flex min-w-0 items-center gap-2">
            <CurrentIcon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{part}</span>
          </span>
          <ChevronDownIcon
            aria-hidden
            className="size-4 shrink-0 stroke-[1.8] text-muted-foreground"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          // Measured from the face, which ends 8 px inside its target.
          sideOffset={-4}
          aria-label={m['practice.parts']()}
          // Opened with a pointer, the menu itself takes the focus and nothing is lit: hand it on,
          // once, so leaving the list later does not light the first row again.
          onFocus={() => {
            if (!opened.current) return
            opened.current = false
            leadItem.current?.focus({ preventScroll: true })
          }}
          className="w-max min-w-(--anchor-width)"
          // After a pointer picks a part the practice keys come next (Space is Play, 12 §8): focus
          // goes to the page's focus sink. Closed from the keyboard, it returns to the trigger.
          finalFocus={(type) => (type === 'keyboard' ? true : document.getElementById('main'))}
        >
          <DropdownMenuGroup>
            <DropdownMenuRadioGroup
              value={current}
              onValueChange={(value) => {
                const chosen = list.parts.find((entry) => entry.instrument === value)
                if (chosen) onChoose(chosen.instrument)
              }}
            >
              {entries.map((entry) => {
                const Icon = INSTRUMENT_ICON[entry.instrument]
                return (
                  <DropdownMenuRadioItem
                    key={entry.instrument}
                    ref={entry.instrument === lead ? leadItem : undefined}
                    value={entry.instrument}
                    closeOnClick
                    // Lit before anything is pointed at, so it has to be plain to see: `hover` is one
                    // step from the menu's own ground in Dark.
                    className={cn(SELECT_ROW, 'gap-2 focus:bg-segment-track dark:focus:bg-segment')}
                  >
                    <Icon aria-hidden className="text-muted-foreground" />
                    <span className="flex items-baseline gap-2 whitespace-nowrap">
                      {instrumentLabel(entry.instrument)}
                      {entry.chordsOnly && (
                        <span className="text-caption text-muted-foreground">
                          {m['practice.part_chords_only']()}
                        </span>
                      )}
                    </span>
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          {list.absent.length > 0 && (
            <p
              data-slot="parts-absent"
              className="max-w-52 px-3 py-1.5 text-caption text-muted-foreground"
            >
              {m['practice.parts_absent']({ parts: either(list.absent.map(lower)) })}
            </p>
          )}
          {list.older && (
            <>
              <DropdownMenuSeparator />
              {finding ? (
                <p className="max-w-64 px-3 py-2 text-caption text-muted-foreground">
                  {m['practice.finding_parts']()}
                </p>
              ) : (
                <>
                  <DropdownMenuItem onClick={onFindParts} className={cn(SELECT_ROW, 'gap-2')}>
                    <SearchIcon aria-hidden />
                    {m['practice.find_parts']()}
                  </DropdownMenuItem>
                  <p className="max-w-64 px-3 pb-2 text-caption text-muted-foreground">
                    {m['practice.find_parts_hint']({ part: lower(current) })}
                  </p>
                </>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** On a phone the bar has no room for a fifth control: the parts are the first rows of the ⋯
 * panel, the chosen one with the ink edge and a check. */
export function PartRows({
  list,
  current,
  finding = false,
  onChoose,
  onFindParts,
}: PartSwitcherProps) {
  if (!hasSwitcher(list)) return null
  return (
    <section aria-labelledby="part-rows" data-slot="part-rows" className="flex flex-col gap-1">
      <h2 id="part-rows" className="px-3 pt-1.5 text-caption text-faint-foreground">
        {m['practice.parts']()}
      </h2>
      <ChoiceRowGroup
        aria-labelledby="part-rows"
        className="gap-0.5"
        value={current}
        onValueChange={(value) => {
          const chosen = list.parts.find((entry) => entry.instrument === value)
          if (chosen) onChoose(chosen.instrument)
        }}
      >
        {list.parts.map((entry) => (
          <ChoiceRow
            key={entry.instrument}
            size="sm"
            value={entry.instrument}
            label={instrumentLabel(entry.instrument)}
            description={entry.chordsOnly ? m['practice.part_chords_only']() : undefined}
          />
        ))}
      </ChoiceRowGroup>
      {list.absent.length > 0 && (
        <p className="px-3 py-1.5 text-caption text-muted-foreground">
          {m['practice.parts_absent']({ parts: either(list.absent.map(lower)) })}
        </p>
      )}
      {list.older &&
        (finding ? (
          <p className="px-3 py-1.5 text-caption text-muted-foreground">
            {m['practice.finding_parts']()}
          </p>
        ) : (
          <Button variant="quiet" className="justify-start" onClick={onFindParts}>
            <SearchIcon aria-hidden />
            {m['practice.find_parts']()}
          </Button>
        ))}
      <div className="-mx-2 my-1 h-px bg-border" />
    </section>
  )
}
