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
import { keysFor, type LearnedKeys } from './model/keymap'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'
import { appShortcuts, matchesShortcut, SHORTCUT_GROUPS, type ShortcutRow } from './shortcut-groups'

// The `?` shortcuts overlay (27 §3.7.4, s47 direction §7), on every layout. Each row is the action
// in words with its keys as caps, so the list reads as a reference and not as a wall of buttons.
// The field at the top narrows it by an action's words or a key; the vocals' keys are listed only
// for a sung part.

/** The Fix page's keys, which mean what that page can do (12 §8). */
const fixRows = (learned: LearnedKeys): ShortcutRow[] => [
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
  let sections = SHORTCUT_GROUPS.filter((group) => sung || group.id !== 'vocals').map((group) => ({
    title: group.title(),
    rows: [
      // Y answers on the Fix page alone, where its own list names it.
      ...group.actions
        .filter((action) => action !== 'acceptFix')
        .map((action) => ({
          label: actionLabel(action),
          keys: keysFor(action, learned).map(keyLabel),
        })),
      ...group.fixed(),
    ],
  }))
  if (page === 'fix') {
    sections = [
      { title: m['shortcuts.group_fix'](), rows: fixRows(learned) },
      ...sections.filter((section) => section.title === m['shortcuts.group_speed']()),
    ]
  }
  sections.push({
    title: m['shortcuts.group_app'](),
    rows: appShortcuts(m['shortcuts.this_list']()),
  })
  const wanted = query.trim().toLowerCase()
  const shown = sections
    .map((section) => ({
      ...section,
      rows: wanted ? section.rows.filter((row) => matchesShortcut(row, wanted)) : section.rows,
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
