import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { m } from '@/lib/i18n'
import { buttonVariants } from '@/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog'
import { PedalIcon } from '@/ui/icons'
import { Input } from '@/ui/input'
import { Kbd, KbdGroup } from '@/ui/kbd'
import { actionLabel, keyLabel } from './input-mapper'
import { useKeys } from './keys-store'
import { type Action, keysFor, type LearnedKeys, LOOP_BARS, SPEED_KEYS } from './model/keymap'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// The `?` shortcuts overlay (27 §3.7.4, s47 direction §7), on every layout. Each row is the action
// in words with its keys as caps, so the list reads as a reference and not as a wall of buttons.
// The field at the top narrows it by an action's words or a key; the vocals' keys are listed only
// for a sung part.

type Row = { label: string; keys: string[] }

/** Practice's keys, or the Fix page's, which mean what that page can do (12 §8). */
const GROUPS: { title: () => string; actions: Action[] }[] = [
  {
    title: () => m['shortcuts.group_play'](),
    actions: ['playPause', 'restart', 'next', 'fromTop', 'pedalLeft', 'pedalRight'],
  },
  {
    title: () => m['shortcuts.group_loop'](),
    actions: ['toggleLoop', 'loopBack', 'loopForward', 'countIn', 'click'],
  },
  { title: () => m['shortcuts.group_speed'](), actions: ['slower', 'faster'] },
  { title: () => m['shortcuts.group_pass'](), actions: ['clean', 'notYet'] },
  {
    title: () => m['shortcuts.group_view'](),
    actions: ['tools', 'view', 'nextPart', 'marks', 'mutePart'],
  },
  {
    title: () => m['shortcuts.group_fix'](),
    actions: ['nextUnsure', 'previousUnsure', 'fixBar'],
  },
  {
    title: () => m['shortcuts.group_vocals'](),
    actions: ['previousPhrase', 'nextPhrase', 'cueNote'],
  },
]

const fixRows = (learned: LearnedKeys): Row[] => [
  { label: m['shortcuts.fix_hear'](), keys: keysFor('playPause', learned).map(keyLabel) },
  {
    label: m['shortcuts.fix_again'](),
    keys: [...keysFor('fromTop', learned), ...keysFor('pedalLeft', learned)].map(keyLabel),
  },
  { label: m['shortcuts.fix_choose'](), keys: ['1', '2', '3', '4', '5'] },
  { label: m['shortcuts.fix_decide'](), keys: keysFor('acceptFix', learned).map(keyLabel) },
  { label: m['shortcuts.fix_go'](), keys: keysFor('pedalRight', learned).map(keyLabel) },
  {
    label: m['shortcuts.next_unsure'](),
    keys: [...keysFor('nextUnsure', learned), 'ArrowRight'].map(keyLabel),
  },
  {
    label: m['shortcuts.previous_unsure'](),
    keys: [...keysFor('previousUnsure', learned), 'ArrowLeft'].map(keyLabel),
  },
  { label: m['fix.no_note'](), keys: [m['fix.key_delete']()] },
  { label: m['shortcuts.marks'](), keys: keysFor('marks', learned).map(keyLabel) },
]

export function ShortcutsOverlay({ page = 'practice' }: { page?: 'practice' | 'fix' }) {
  const open = usePracticeUi((s) => s.shortcutsOpen)
  const learned = useKeys((s) => s.learned)
  const sung = usePractice().layers.melody
  const [query, setQuery] = useState('')
  const rows = (actions: Action[]): Row[] =>
    actions.map((action) => ({
      label: actionLabel(action),
      keys: keysFor(action, learned).map(keyLabel),
    }))
  const sections: { title: string; rows: Row[] }[] = GROUPS.filter(
    (group) => sung || !group.actions.includes('cueNote'),
  ).map((group) => ({
    title: group.title(),
    rows: rows(group.actions),
  }))
  // The digit keys are fixed: loops of 1, 2, 4 and 8 bars, and the speeds with Shift.
  sections[1]?.rows.push({
    label: m['shortcuts.loop_bars'](),
    keys: LOOP_BARS.map(String),
  })
  sections[2]?.rows.push({
    label: m['shortcuts.fine_speed'](),
    keys: [keyLabel('Shift+,'), keyLabel('Shift+.')],
  })
  sections[2]?.rows.push({
    label: m['shortcuts.speed_keys'](),
    keys: Object.keys(SPEED_KEYS).map(keyLabel),
  })
  const speed = sections[2]
  if (page === 'fix' && speed) {
    sections.length = 0
    sections.push({ title: m['shortcuts.group_fix'](), rows: fixRows(learned) }, speed)
  }
  sections.push({
    title: m['shortcuts.group_app'](),
    rows: [
      {
        label: m['shortcuts.palette'](),
        keys: [m['nav.palette_key_mac'](), m['nav.palette_key']()],
      },
      { label: m['shortcuts.this_list'](), keys: ['?'] },
      { label: m['shortcuts.escape'](), keys: [keyLabel('Escape')] },
      {
        label: m['shortcuts.undo'](),
        keys: [m['shortcuts.key_undo_mac'](), m['shortcuts.key_undo']()],
      },
      {
        label: m['shortcuts.redo'](),
        keys: [m['shortcuts.key_redo_mac'](), m['shortcuts.key_redo']()],
      },
    ],
  })
  const wanted = query.trim().toLowerCase()
  const shown = sections
    .map((section) => ({
      ...section,
      rows: wanted
        ? section.rows.filter(
            (row) =>
              row.label.toLowerCase().includes(wanted) ||
              row.keys.some((key) => key.toLowerCase() === wanted),
          )
        : section.rows,
    }))
    .filter((section) => section.rows.length > 0)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => usePracticeUi.setState({ shortcutsOpen: next })}
      onOpenChangeComplete={(next) => !next && setQuery('')}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{m['practice.shortcuts']()}</DialogTitle>
          <DialogDescription>{m['shortcuts.description']()}</DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={m['shortcuts.search']()}
          placeholder={m['shortcuts.search']()}
        />
        {shown.length === 0 && (
          <p role="status" className="text-body-sm text-muted-foreground">
            {m['shortcuts.search_none']({ query: query.trim() })}
          </p>
        )}
        <div data-slot="shortcut-groups" className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {shown.map((section) => (
            <section key={section.title} className="flex flex-col">
              <h3 className="border-b border-border pb-1.5 text-label-sm text-muted-foreground">
                {section.title}
              </h3>
              <dl className="m-0 flex flex-col">
                {section.rows.map((row) => (
                  <div
                    key={row.label}
                    data-slot="shortcut-row"
                    className="flex min-h-10 items-center justify-between gap-4 border-b border-border py-1.5"
                  >
                    <dt className="text-body-sm text-foreground">{row.label}</dt>
                    <dd className="m-0 shrink-0">
                      <KbdGroup>
                        {row.keys.map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </KbdGroup>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <Link
          to="/settings/keyboard"
          hash="pedal"
          className={buttonVariants({ variant: 'outline', className: 'self-start' })}
          onClick={() => usePracticeUi.setState({ shortcutsOpen: false })}
        >
          <PedalIcon aria-hidden />
          {m['shortcuts.set_up_pedal']()}
        </Link>
      </DialogContent>
    </Dialog>
  )
}
