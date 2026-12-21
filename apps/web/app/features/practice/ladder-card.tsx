import { useId, useRef } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { NumberField } from '@/ui/number-field'
import { PanelSection } from '@/ui/panel'
import { LadderIcon, SpeedLadder } from '@/ui/speed-ladder'
import { Switch } from '@/ui/switch'
import { OptionSegments } from '../common/option-segments'
import { SwitchRow } from '../common/switch-row'
import {
  defaultLadder,
  LADDER_MAX_PCT,
  LADDER_MIN_PCT,
  type LadderSettings,
  type LadderView,
  withSetting,
} from './model/ladder'
import { usePractice } from './practice-context'

// The Speed ladder column of the Loop dialog (27 §3.7.4; 12 §5). Every number is the learner's to
// change, in place: the ladder is a default, not a method. It loads with the Loop dialog, outside
// the practice route's budget.

const list = new Intl.ListFormat('en', { type: 'conjunction' })

/** The ladder in words: "70 percent done, 75 percent now, 80 percent next". */
export function ladderLabel(view: LadderView): string {
  const done = view.rungs.slice(0, view.current).map(String)
  const current = String(view.rungs[view.current] ?? '')
  const doneText =
    done.length > 3
      ? m['ladder.aria_span']({ from: done[0] ?? '', to: done.at(-1) ?? '' })
      : list.format(done)
  const next = view.rungs[view.current + 1]
  if (next === undefined) {
    return done.length > 0
      ? m['ladder.aria_goal']({ done: doneText, current })
      : m['ladder.aria_goal_only']({ current })
  }
  return done.length > 0
    ? m['ladder.aria']({ done: doneText, current, next: String(next) })
    : m['ladder.aria_start']({ current, next: String(next) })
}

/** "Up 5 % after 3 clean passes. Clean pass 3 of 3 at 75 % moves you to 80 %." */
function summary(settings: LadderSettings, view: LadderView, speedPct: number): string {
  const step = formatPercent(settings.step_pct)
  const rule =
    settings.plays_per_step === 1
      ? m['ladder.summary_one']({ step })
      : m['ladder.summary']({ step, passes: String(settings.plays_per_step) })
  const pass = { pass: String(view.pass), of: String(view.of), speed: formatPercent(speedPct) }
  const last = view.pass >= view.of
  if (view.nextPct !== null) {
    const next = formatPercent(view.nextPct)
    return `${rule} ${last ? m['ladder.next_up_last']({ ...pass, next }) : m['ladder.next_up']({ ...pass, next })}`
  }
  if (settings.on_goal === 'keep') return `${rule} ${m['ladder.goal_keep']({ speed: pass.speed })}`
  return `${rule} ${last ? m['ladder.goal_stop_last'](pass) : m['ladder.goal_stop'](pass)}`
}

// One of the ladder's numbers: its name over a stepper, in place (no popover: the Loop dialog has
// the room, and nothing opens from a dialog, loop-mix-dialogs research §2).
function Stepper({
  label,
  value,
  min,
  max,
  step,
  unit,
  fewer,
  more,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  fewer: string
  more: string
  onChange: (value: number) => void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden className="text-label-sm text-muted-foreground">
        {label}
      </span>
      <NumberField
        fill
        inputLabel={label}
        value={value}
        min={min}
        max={max}
        step={step}
        {...(unit ? { unit } : {})}
        decrementLabel={fewer}
        incrementLabel={more}
        onValueChange={(next) => next !== null && onChange(Math.round(next))}
      />
    </div>
  )
}

export function LadderCard() {
  const practice = usePractice()
  const { player, ladder: view, best } = practice
  const cleanPasses = usePracticeDefaults((s) => s.ladderCleanPasses)
  const titleId = useId()
  // Switching the ladder off and on again brings its settings back.
  const remembered = useRef<LadderSettings | null>(null)
  const settings = player.ladder?.settings
  const change = (patch: Partial<LadderSettings>) => {
    if (settings) practice.setLadder(withSetting(settings, patch))
  }
  return (
    <PanelSection aria-labelledby={titleId} data-slot="ladder-card">
      <div className="flex min-h-target-practice items-center gap-2.5">
        <LadderIcon aria-hidden strokeWidth={1.8} className="size-5 text-muted-foreground" />
        <h3 id={titleId} className="min-w-0 flex-1 text-label">
          {m['ladder.title']()}
        </h3>
        <Switch
          aria-labelledby={titleId}
          checked={settings !== undefined}
          onCheckedChange={(on) => {
            if (on) {
              practice.setLadder(
                remembered.current ?? defaultLadder(best, cleanPasses, player.speedPct),
              )
            } else {
              remembered.current = settings ?? null
              practice.setLadder(null)
            }
          }}
        />
      </div>
      {settings && view ? (
        <>
          <SpeedLadder rungs={view.rungs} current={view.current} label={ladderLabel(view)} />
          <p className="text-body-sm text-muted-foreground tabular-nums">
            {summary(settings, view, view.speedPct)}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Stepper
              label={m['ladder.start']()}
              value={settings.start_pct}
              min={LADDER_MIN_PCT}
              max={LADDER_MAX_PCT}
              step={5}
              unit="%"
              fewer={m['ladder.start_lower']()}
              more={m['ladder.start_raise']()}
              onChange={(start_pct) => change({ start_pct })}
            />
            <Stepper
              label={m['ladder.goal']()}
              value={settings.end_pct}
              min={LADDER_MIN_PCT}
              max={LADDER_MAX_PCT}
              step={5}
              unit="%"
              fewer={m['ladder.goal_lower']()}
              more={m['ladder.goal_raise']()}
              onChange={(end_pct) => change({ end_pct })}
            />
            <Stepper
              label={m['ladder.step']()}
              value={settings.step_pct}
              min={1}
              max={50}
              step={1}
              unit="%"
              fewer={m['ladder.step_smaller']()}
              more={m['ladder.step_bigger']()}
              onChange={(step_pct) => change({ step_pct })}
            />
            <Stepper
              label={m['ladder.passes']()}
              value={settings.plays_per_step}
              min={1}
              max={20}
              step={1}
              fewer={m['ladder.fewer_passes']()}
              more={m['ladder.more_passes']()}
              onChange={(plays_per_step) => change({ plays_per_step })}
            />
            <Stepper
              label={m['ladder.back_down']()}
              value={settings.drop_after_misses}
              min={0}
              max={5}
              step={1}
              fewer={m['ladder.fewer_misses']()}
              more={m['ladder.more_misses']()}
              onChange={(drop_after_misses) => change({ drop_after_misses })}
            />
            <p className="self-end pb-1 text-body-sm text-muted-foreground">
              {settings.drop_after_misses === 0
                ? m['ladder.back_down_off']()
                : settings.drop_after_misses === 1
                  ? m['ladder.back_down_hint_one']()
                  : m['ladder.back_down_hint']({ misses: String(settings.drop_after_misses) })}
            </p>
          </div>
          <SwitchRow
            label={m['ladder.count_in_each']()}
            checked={settings.count_in_each_pass}
            onCheckedChange={(on) => change({ count_in_each_pass: on })}
          />
          <OptionSegments
            label={m['ladder.on_goal']()}
            value={settings.on_goal}
            options={[
              { value: 'keep', label: m['ladder.on_goal_keep']() },
              { value: 'stop', label: m['ladder.on_goal_stop']() },
            ]}
            onChange={(on_goal) => change({ on_goal })}
          />
        </>
      ) : (
        <p className="text-body-sm text-muted-foreground">{m['ladder.off_hint']()}</p>
      )}
    </PanelSection>
  )
}
