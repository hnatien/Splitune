import { useRouterState } from '@tanstack/react-router'
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { PedalIcon } from '@/ui/icons'
import { Input } from '@/ui/input'
import { Kbd, KbdGroup } from '@/ui/kbd'
import { WithTooltip } from '@/ui/tooltip'
import { actionLabel, keyLabel } from '../practice/input-mapper'
import { useKeys } from '../practice/keys-store'
import { type Action, activeDefaults } from '../practice/model/keymap'
import { appShortcuts, matchesShortcut, SHORTCUT_GROUPS } from '../practice/shortcut-groups'
import { PedalPicture, type PedalSide } from './pedal-picture'
import { SettingRows, SettingSection, SettingsPage, SwitchSetting } from './setting-row'
import { isSingleKeyCap, type KeyPress, useKeyTest } from './use-key-test'

// Settings → Keyboard & pedal (27 §3.9, 12 §8). First the pedal, drawn: press it, or any key, and
// the picture and the line under it say what it does, with nothing to focus first; its two sides
// stand under their halves, each with its key and Change. Then every shortcut by what it is for,
// as the `?` overlay groups them, with one quiet pedal button a row for a pedal with more buttons
// than two. A practice "Set it up" link (`/settings/keyboard#pedal`) lands on the left side's Change.

/** The hash a "Set it up" link carries. */
const PEDAL_HASH = 'pedal'
const SIDES = [
  { side: 'left', action: 'pedalLeft' },
  { side: 'right', action: 'pedalRight' },
] as const satisfies { side: PedalSide; action: Action }[]

export function KeyboardSettings() {
  const picture = useRef<HTMLDivElement>(null)
  const { last, pressed } = useKeyTest(picture)
  return (
    <SettingsPage title={m['settings.keyboard']()} intro={m['shortcuts.settings_intro']()}>
      <Pedal picture={picture} last={last} pressed={pressed} />
      <Shortcuts pressed={pressed} />
    </SettingsPage>
  )
}

function Pedal({
  picture,
  last,
  pressed,
}: {
  picture: React.RefObject<HTMLDivElement | null>
  last: KeyPress | null
  pressed: KeyPress | null
}) {
  const learned = useKeys((s) => s.learned)
  const learning = useKeys((s) => s.learning)
  const reset = useKeys((s) => s.reset)
  const change = useRef<HTMLButtonElement>(null)
  const hash = useRouterState({ select: (state) => state.location.hash })
  useEffect(() => {
    if (hash === PEDAL_HASH) change.current?.focus({ preventScroll: true })
  }, [hash])
  const waiting = SIDES.find(({ action }) => action === learning)?.side ?? null
  return (
    <SettingSection
      id={PEDAL_HASH}
      title={m['shortcuts.pedal_title']()}
      description={m['shortcuts.pedal_hint']()}
      aside={
        Object.keys(learned).length > 0 && (
          <Button
            variant="quiet"
            size="sm"
            className="-my-2.5 -mr-3.5"
            aria-label={m['shortcuts.pedal_reset']()}
            onClick={() => {
              reset()
              // It leaves with what it reset, and takes focus with it.
              change.current?.focus({ preventScroll: true })
            }}
          >
            {m['shortcuts.reset']()}
          </Button>
        )
      }
    >
      <div
        ref={picture}
        className="flex flex-col items-center gap-4 rounded-panel bg-background px-4 pt-8 pb-5 inset-ring inset-ring-border"
      >
        <PedalPicture
          pressed={pressed?.side ?? null}
          waiting={waiting}
          className="w-full max-w-90"
        />
        <p
          role="status"
          data-slot="key-test"
          className="flex min-h-10 items-center justify-center gap-2 text-center text-body-sm text-muted-foreground"
        >
          {waiting ? (
            <span className="text-foreground">
              {waiting === 'left'
                ? m['shortcuts.pedal_press_left']()
                : m['shortcuts.pedal_press_right']()}
            </span>
          ) : learning ? (
            m['shortcuts.learning']({ action: actionLabel(learning) })
          ) : last ? (
            <>
              <Kbd className="border-edge text-foreground">{last.key}</Kbd>
              <span className="text-foreground">{last.does}</span>
            </>
          ) : (
            m['shortcuts.test_hint']()
          )}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 pt-1 sm:gap-x-8">
        {SIDES.map(({ side, action }) => (
          <Side key={side} side={side} action={action} change={side === 'left' ? change : null} />
        ))}
      </div>
    </SettingSection>
  )
}

/** One half of the pedal: what it means, what it does, the key it sends and Change. */
function Side({
  side,
  action,
  change,
}: {
  side: PedalSide
  action: Action
  change: React.Ref<HTMLButtonElement> | null
}) {
  const { learned, learning, startLearning, cancel, forget } = useKeys()
  const left = side === 'left'
  const now = learning === action
  const own = learned[action]
  const usual = activeDefaults(action, learned)[0]
  const sends = own ?? usual
  return (
    <div data-slot="pedal-side" data-side={side} className="flex flex-col">
      <h3 className="flex flex-col">
        <span className="text-body-sm text-muted-foreground">
          {left ? m['help.pedal_left']() : m['help.pedal_right']()}
        </span>{' '}
        <span className="text-title">
          {left ? m['help.pedal_left_means']() : m['help.pedal_right_means']()}
        </span>
      </h3>
      <p className="mt-0.5 flex-1 text-body-sm text-pretty text-muted-foreground">
        {left ? m['shortcuts.pedal_left_does']() : m['shortcuts.pedal_right_does']()}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3">
        {!now &&
          (sends ? (
            <Kbd>{keyLabel(sends)}</Kbd>
          ) : (
            <span className="text-body-sm text-muted-foreground">
              {m['shortcuts.pedal_no_key']()}
            </span>
          ))}
        <Button
          ref={change}
          size="sm"
          aria-label={
            now
              ? undefined
              : left
                ? m['shortcuts.pedal_change_left']()
                : m['shortcuts.pedal_change_right']()
          }
          onClick={() => (now ? cancel() : startLearning(action))}
        >
          {now ? m['shortcuts.pedal_cancel']() : m['shortcuts.pedal_change']()}
        </Button>
        {now && own !== undefined && usual !== undefined && (
          <Button size="sm" variant="quiet" data-slot="remove-pedal" onClick={() => forget(action)}>
            {m['shortcuts.pedal_use_default']({ key: keyLabel(usual) })}
          </Button>
        )}
      </div>
    </div>
  )
}

function Shortcuts({ pressed }: { pressed: KeyPress | null }) {
  const learned = useKeys((s) => s.learned)
  const singleKeys = useKeys((s) => s.singleKeys)
  const setSingleKeys = useKeys((s) => s.setSingleKeys)
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const groups = [
    ...SHORTCUT_GROUPS.map((group) => ({
      id: group.id as string,
      title: group.title(),
      rows: [
        // The pedal's two sides have their own place above.
        ...group.actions
          .filter((action) => !SIDES.some((side) => side.action === action))
          .map((action) => ({
            action,
            label: actionLabel(action),
            keys: activeDefaults(action, learned).map(keyLabel),
          })),
        ...group.fixed().map((row) => ({ ...row, action: null })),
      ],
    })),
    {
      id: 'app',
      title: m['shortcuts.group_app'](),
      rows: appShortcuts(m['practice.shortcuts']()).map((row) => ({ ...row, action: null })),
    },
  ]
    .map((group) => ({
      ...group,
      rows: wanted ? group.rows.filter((row) => matchesShortcut(row, wanted)) : group.rows,
    }))
    .filter((group) => group.rows.length > 0)
  return (
    <SettingSection
      id="shortcuts"
      title={m['shortcuts.list_title']()}
      description={m['shortcuts.list_hint']()}
    >
      <SettingRows>
        <SwitchSetting
          label={m['shortcuts.single_keys']()}
          hint={m['shortcuts.single_keys_hint']()}
          checked={singleKeys}
          onChange={setSingleKeys}
        />
      </SettingRows>
      <Input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={m['shortcuts.search']()}
        placeholder={m['shortcuts.search']()}
      />
      {groups.length === 0 && (
        <p role="status" className="py-3 text-body-sm text-muted-foreground">
          {m['shortcuts.search_none']({ query: query.trim() })}
        </p>
      )}
      <div className="flex flex-col gap-7 pt-3">
        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`shortcuts-${group.id}`}>
            <h3
              id={`shortcuts-${group.id}`}
              className="border-b border-border pb-2 text-label-sm text-muted-foreground"
            >
              {group.title}
            </h3>
            <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
              {group.rows.map((row) => (
                <ShortcutItem
                  key={row.label}
                  {...row}
                  singleKeys={singleKeys}
                  pressed={pressed?.key ?? null}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </SettingSection>
  )
}

/** An action, its keys, and the pedal button; a fixed key keeps that column empty. */
function ShortcutItem({
  action,
  label,
  keys,
  singleKeys,
  pressed,
}: {
  action: Action | null
  label: string
  keys: string[]
  singleKeys: boolean
  /** The cap of the key going down: its caps here take the ink edge. */
  pressed: string | null
}) {
  const own = useKeys((s) => (action ? s.learned[action] : undefined))
  const now = useKeys((s) => action !== null && s.learning === action)
  return (
    <li
      data-slot="shortcut-row"
      data-action={action ?? undefined}
      data-current={now || undefined}
      className="relative flex min-h-target flex-wrap items-center justify-end gap-x-3 data-current:before:absolute data-current:before:inset-y-2 data-current:before:-left-3 data-current:before:w-0.5 data-current:before:rounded-full data-current:before:bg-selected"
    >
      {/* The prompt stands under the name, so the row keeps its height while it waits. */}
      <span className={cn('flex min-w-0 flex-1 basis-35 flex-col', now ? 'py-1' : 'py-2')}>
        <span data-slot="shortcut-name" className="text-body-sm">
          {label}
        </span>
        {now && (
          <span className="text-caption text-muted-foreground">
            {m['shortcuts.pedal_waiting']()}
          </span>
        )}
      </span>
      {!now && (
        <KbdGroup className="flex-wrap justify-end">
          {keys.map((key) => (
            <Kbd
              key={key}
              data-pressed={pressed === key || undefined}
              className={cn(
                !singleKeys && isSingleKeyCap(key) && 'border-dashed text-faint-foreground',
                'data-pressed:border-selected data-pressed:text-foreground',
              )}
            >
              {key}
            </Kbd>
          ))}
        </KbdGroup>
      )}
      {action ? (
        <PedalButton action={action} label={label} own={own} now={now} pressed={pressed} />
      ) : (
        <span aria-hidden className="-mr-2.5 w-target" />
      )}
    </li>
  )
}

function PedalButton({
  action,
  label,
  own,
  now,
  pressed,
}: {
  action: Action
  label: string
  own: string | undefined
  now: boolean
  pressed: string | null
}) {
  const { startLearning, cancel, forget } = useKeys()
  const name = own
    ? m['shortcuts.pedal_edit']({ action: label })
    : m['shortcuts.pedal_add']({ action: label })
  const cap = own === undefined ? null : keyLabel(own)
  return (
    <span className="-mr-2.5 flex items-center">
      {now && own !== undefined && (
        <Button
          size="sm"
          variant="quiet"
          data-slot="remove-pedal"
          aria-label={m['shortcuts.pedal_remove_for']({ action: label })}
          onClick={() => forget(action)}
        >
          {m['shortcuts.pedal_remove']()}
        </Button>
      )}
      {/* One button through both states, so focus stays on it while the key is awaited. */}
      <WithTooltip label={now ? m['shortcuts.pedal_cancel']() : name}>
        <Button
          size="sm"
          variant="quiet"
          className={cn('min-w-target', !now && 'px-2.5')}
          aria-label={now ? undefined : name}
          onClick={() => (now ? cancel() : startLearning(action))}
        >
          {now ? (
            m['shortcuts.pedal_cancel']()
          ) : (
            <>
              <PedalIcon aria-hidden />
              {cap && (
                <Kbd
                  data-pressed={pressed === cap || undefined}
                  className="data-pressed:border-selected data-pressed:text-foreground"
                >
                  {cap}
                </Kbd>
              )}
            </>
          )}
        </Button>
      </WithTooltip>
    </span>
  )
}
