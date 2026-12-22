import type { Meta, StoryObj } from '@storybook/react-vite'
import { LayoutGridIcon, ListIcon, MetronomeIcon } from 'lucide-react'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import {
  BOTH_THEMES,
  BOTH_THEMES_MORE_CONTRAST,
  contrast,
  DAYLIGHT,
  edgeOf,
  expectFocusRing,
  expectInkEdge,
  expectSegment,
  expectSegmentFocus,
  expectTargets,
  expectUnavailable,
  isClear,
  isSegmentClear,
  StateGrid,
  surfaceOf,
  themeFrames,
} from './story-kit.tsx'
import { Toggle } from './toggle.tsx'
import { ToggleGroup, ToggleGroupItem } from './toggle-group.tsx'

// Doc 26 §12.1 `.chip` (Toggle) : "on" is never a grey fill. ToggleGroup is the segmented bar, whose chosen segment is one;
// `invert` is for the one- and two-letter toggles (M, S).
const meta = { title: 'Base/Toggle', component: Toggle } satisfies Meta<typeof Toggle>
export default meta
type Story = StoryObj<typeof meta>

function Chip(props: { defaultPressed?: boolean; disabled?: boolean; label?: string }) {
  const [pressed, setPressed] = useState(props.defaultPressed ?? false)
  const label = props.label ?? 'Guitar'
  return (
    <Toggle
      pressed={pressed}
      onPressedChange={setPressed}
      disabled={props.disabled ?? false}
      aria-label={props.disabled ? `${label}, unavailable` : undefined}
    >
      {label}
    </Toggle>
  )
}

export const Default: Story = { render: () => <Chip />, globals: BOTH_THEMES }
export const On: Story = {
  render: () => <Chip defaultPressed label="All" />,
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      const chip = within(frame).getByRole('button', { name: 'All' })
      await expect(chip).toHaveAttribute('aria-pressed', 'true')
      // The edge is the cue: the 1.5 px ink edge at ≥ 3:1, with no fill behind the label.
      await expectInkEdge(chip)
      await expect(isClear(getComputedStyle(chip).backgroundColor)).toBe(true)
      await expect(contrast(getComputedStyle(chip).color, surfaceOf(frame))).toBeGreaterThanOrEqual(
        7,
      )
    }
  },
}
export const Disabled: Story = {
  render: () => <Chip disabled label="Vocals" />,
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      const chip = within(frame).getByRole('button')
      // Faint text and a dashed ≥ 3:1 --edge, never an opacity fade or the solid ring of "on".
      await expectUnavailable(chip, 'unavailable', true)
    }
  },
}

export const Hover: Story = {
  render: () => <Chip />,
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole('button')
    await userEvent.hover(chip)
    await expect(chip).toBeVisible()
  },
}
export const HoverDaylight: Story = { ...Hover, globals: DAYLIGHT }

export const Focus: Story = {
  render: () => <Chip />,
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole('button', { name: 'Guitar' })
    await userEvent.tab()
    await expect(chip).toHaveFocus()
    await expectFocusRing(chip)
  },
}
export const FocusDaylight: Story = { ...Focus, globals: DAYLIGHT }

export const Pressed: Story = {
  render: () => <Chip />,
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole('button', { name: 'Guitar' })
    await userEvent.tab()
    await userEvent.keyboard(' ')
    await expect(chip).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(chip)
    await expect(chip).toHaveAttribute('aria-pressed', 'false')
  },
}

/** Chips paint a 40 px face inside a 44 box (48 in practice density), V12. */
export const Targets: Story = {
  render: () => (
    <div className="flex gap-1.5">
      <Chip defaultPressed label="All" />
      <Chip />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const chips = within(canvasElement).getAllByRole('button')
    await expectTargets(chips, 44)
    for (const chip of chips) await expect(chip.clientHeight).toBe(40)
  },
}
export const TargetsPracticeDensity: Story = {
  ...Targets,
  globals: { density: 'practice' },
  play: async ({ canvasElement }) => {
    const chips = within(canvasElement).getAllByRole('button')
    await expectTargets(chips, 48)
    for (const chip of chips) await expect(chip.clientHeight).toBe(40)
  },
}

/** A setting's toggle carries a dot too: hollow when off, filled with the ink when on. */
export const WithDot: Story = {
  render: () => (
    <div className="flex gap-1.5">
      <Toggle dot defaultPressed>
        Count-in
      </Toggle>
      <Toggle dot>Metronome</Toggle>
    </div>
  ),
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      const dot = (name: string) =>
        within(frame)
          .getByRole('button', { name })
          .querySelector('[data-slot=toggle-dot]') as HTMLElement
      await expect(isClear(getComputedStyle(dot('Count-in')).backgroundColor)).toBe(false)
      await expect(isClear(getComputedStyle(dot('Metronome')).backgroundColor)).toBe(true)
      await expect(edgeOf(dot('Metronome'))?.width).toBe(1.5)
    }
  },
}

/** M and S: the inverted pill (the ink, its letter in the page colour at ≥ 4.5:1). */
export const Inverted: Story = {
  render: () => (
    <div className="flex gap-1.5">
      <Toggle variant="invert" defaultPressed aria-label="Mute guitar">
        M
      </Toggle>
      <Toggle variant="invert" aria-label="Solo guitar">
        S
      </Toggle>
    </div>
  ),
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      const mute = within(frame).getByRole('button', { name: 'Mute guitar' })
      const solo = within(frame).getByRole('button', { name: 'Solo guitar' })
      const fill = getComputedStyle(mute).backgroundColor
      await expect(contrast(fill, surfaceOf(frame))).toBeGreaterThanOrEqual(3)
      await expect(contrast(getComputedStyle(mute).color, fill)).toBeGreaterThanOrEqual(4.5)
      await expect(isClear(getComputedStyle(solo).backgroundColor)).toBe(true)
    }
  },
}

function ViewGroup({
  disabled = false,
  indicator = false,
}: {
  disabled?: boolean
  indicator?: boolean
}) {
  const [view, setView] = useState(['tab'])
  return (
    <ToggleGroup
      aria-label="View"
      value={view}
      disabled={disabled}
      indicator={indicator}
      onValueChange={(next) => next.length > 0 && setView(next)}
    >
      <ToggleGroupItem value="tab">Tab</ToggleGroupItem>
      <ToggleGroupItem value="notes">Notes</ToggleGroupItem>
      <ToggleGroupItem value="chords">Chords</ToggleGroupItem>
    </ToggleGroup>
  )
}

// The library's grid/list switch.
function IconGroup() {
  const [view, setView] = useState(['grid'])
  return (
    <ToggleGroup
      aria-label="Layout"
      value={view}
      onValueChange={(next) => next.length > 0 && setView(next)}
    >
      <ToggleGroupItem value="grid" aria-label="Grid">
        <LayoutGridIcon aria-hidden />
      </ToggleGroupItem>
      <ToggleGroupItem value="list" aria-label="List">
        <ListIcon aria-hidden />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

/** The chosen item is the filled segment on the group's track; the others show the track. */
const expectChosen = async (group: HTMLElement, chosen: HTMLElement) => {
  for (const item of within(group).getAllByRole('button')) {
    // The fill fades between the two, so it settles a moment after the click.
    if (item === chosen) await waitFor(() => expectSegment(item))
    else await waitFor(() => expect(isSegmentClear(item)).toBe(true))
  }
}

export const Group: Story = {
  render: () => <ViewGroup />,
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      const group = within(frame).getByRole('group')
      const tab = within(frame).getByRole('button', { name: 'Tab' })
      await expect(tab).toHaveAttribute('aria-pressed', 'true')
      await expectChosen(group, tab)
      // Items are the target (44); the bar is drawn smaller inside them.
      await expectTargets(within(frame).getAllByRole('button'), 44)
    }
  },
}

/** Increased contrast draws the ink edge on the segment, since a grey fill is under 3:1. */
export const GroupIncreasedContrast: Story = {
  render: () => <ViewGroup />,
  globals: BOTH_THEMES_MORE_CONTRAST,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement))
      await expectSegment(within(frame).getByRole('button', { name: 'Tab' }), true)
  },
}

export const GroupPressed: Story = {
  render: () => <ViewGroup />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const chords = canvas.getByRole('button', { name: 'Chords' })
    await userEvent.click(chords)
    await expect(chords).toHaveAttribute('aria-pressed', 'true')
    await expectChosen(canvas.getByRole('group'), chords)
  },
}

/** With `indicator` (the practice screen's view switch) the segment is one mark that slides to
 * the new choice: it lies on the chosen item's face, the items carry no fill of their own, and
 * after a press it comes to rest on the item that was pressed. */
export const GroupIndicator: Story = {
  render: () => <ViewGroup indicator />,
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    const liesOn = (mark: HTMLElement, item: HTMLElement) => {
      const a = mark.getBoundingClientRect()
      const b = item.getBoundingClientRect()
      expect(Math.abs(a.left - (b.left + 2))).toBeLessThan(1)
      expect(Math.abs(a.width - (b.width - 4))).toBeLessThan(1)
      expect(Math.abs(a.top + a.height / 2 - (b.top + b.height / 2))).toBeLessThan(1)
      expect(a.height).toBe(28)
    }
    for (const frame of themeFrames(canvasElement)) {
      const group = within(frame).getByRole('group')
      const tab = within(frame).getByRole('button', { name: 'Tab' })
      const chords = within(frame).getByRole('button', { name: 'Chords' })
      const mark = await waitFor(() => {
        const found = group.querySelector<HTMLElement>('[data-slot=toggle-indicator]')
        if (!found) throw new Error('no indicator yet')
        return found
      })
      await waitFor(() => liesOn(mark, tab))
      await expect(isClear(getComputedStyle(mark).backgroundColor)).toBe(false)
      // The mark is the segment: no item draws a second one over it.
      for (const item of within(group).getAllByRole('button')) {
        await waitFor(() => expect(isSegmentClear(item)).toBe(true))
      }
      await userEvent.click(chords)
      await expect(chords).toHaveAttribute('aria-pressed', 'true')
      await waitFor(() => liesOn(mark, chords))
      await expectTargets(within(group).getAllByRole('button'), 44)
    }
  },
}

/** A hidden group has nothing to measure; once shown, its mark is on the chosen item. */
export const GroupIndicatorHidden: Story = {
  render: () => (
    <div data-testid="host" className="hidden">
      <ViewGroup indicator />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const host = within(canvasElement).getByTestId('host')
    const mark = () => host.querySelector('[data-slot=toggle-indicator]')
    await expect(mark()).toBeNull()
    host.classList.remove('hidden')
    await waitFor(() => expect(mark()?.getBoundingClientRect().height).toBe(28))
  },
}

export const GroupHover: Story = {
  render: () => <ViewGroup />,
  play: async ({ canvasElement }) => {
    const notes = within(canvasElement).getByRole('button', { name: 'Notes' })
    await userEvent.hover(notes)
    await expect(notes).toBeVisible()
  },
}
export const GroupHoverDaylight: Story = { ...GroupHover, globals: DAYLIGHT }

export const GroupFocus: Story = {
  render: () => <ViewGroup />,
  play: async ({ canvasElement }) => {
    await userEvent.tab()
    const tab = within(canvasElement).getByRole('button', { name: 'Tab' })
    await expect(tab).toHaveFocus()
    await expectSegmentFocus(tab)
    await userEvent.keyboard('{ArrowRight}')
    await expect(within(canvasElement).getByRole('button', { name: 'Notes' })).toHaveFocus()
  },
}
export const GroupFocusDaylight: Story = { ...GroupFocus, globals: DAYLIGHT }

export const GroupDisabled: Story = {
  render: () => <ViewGroup disabled />,
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      for (const item of within(frame).getAllByRole('button')) {
        await expect(item).toBeDisabled()
        await expect(getComputedStyle(item).opacity).toBe('1')
      }
    }
  },
}

export const GroupPracticeDensity: Story = {
  render: () => <ViewGroup />,
  globals: { density: 'practice' },
  play: async ({ canvasElement }) => {
    await expectTargets(within(canvasElement).getAllByRole('button'), 48)
  },
}

export const Icons: Story = {
  render: () => <IconGroup />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const grid = canvas.getByRole('button', { name: 'Grid' })
    const list = canvas.getByRole('button', { name: 'List' })
    await expectChosen(canvas.getByRole('group'), grid)
    await userEvent.click(list)
    await expect(list).toHaveAttribute('aria-pressed', 'true')
    await expectChosen(canvas.getByRole('group'), list)
    list.focus()
    await userEvent.keyboard('{ArrowLeft}{Enter}')
    await expect(grid).toHaveAttribute('aria-pressed', 'true')
    await expectChosen(canvas.getByRole('group'), grid)
    await expectTargets(canvas.getAllByRole('button'))
  },
}

// A vertical list (the panel's mix presets): items stretch to the list's width.
function VerticalGroup() {
  const [mix, setMix] = useState(['part-loud'])
  return (
    <ToggleGroup
      aria-label="Mix"
      orientation="vertical"
      value={mix}
      onValueChange={(next) => next.length > 0 && setMix(next)}
      className="w-64"
    >
      {[
        ['part-loud', 'Your part loud'],
        ['minus-one', 'Minus one'],
        ['original', 'Original'],
      ].map(([value, label]) => (
        <ToggleGroupItem key={value} value={value as string} className="justify-start">
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export const Vertical: Story = {
  render: () => <VerticalGroup />,
  globals: BOTH_THEMES,
  play: async ({ canvasElement }) => {
    for (const frame of themeFrames(canvasElement)) {
      const group = within(frame).getByRole('group')
      const original = within(frame).getByRole('button', { name: 'Original' })
      await userEvent.click(original)
      await expectChosen(group, original)
      await expect(original.getBoundingClientRect().width).toBe(group.getBoundingClientRect().width)
    }
  },
}

export const NoneChosen: Story = {
  render: () => (
    <ToggleGroup aria-label="Speed" value={[]}>
      <ToggleGroupItem value="50">50 %</ToggleGroupItem>
      <ToggleGroupItem value="75">75 %</ToggleGroupItem>
    </ToggleGroup>
  ),
  play: async ({ canvasElement }) => {
    for (const item of within(canvasElement).getAllByRole('button')) {
      await expect(item).toHaveAttribute('aria-pressed', 'false')
      await expect(isSegmentClear(item)).toBe(true)
    }
  },
}

const Gallery = () => (
  <StateGrid
    states={[
      ['Chip', <Chip key="c" />],
      ['Chip on', <Chip key="o" defaultPressed label="All" />],
      ['Chip disabled', <Chip key="d" disabled label="Vocals" />],
      [
        'Dot on',
        <Toggle key="dot" dot defaultPressed>
          Count-in
        </Toggle>,
      ],
      [
        'Inverted on',
        <Toggle key="m" variant="invert" defaultPressed aria-label="Mute guitar">
          M
        </Toggle>,
      ],
      [
        'Practice toggle on',
        <Toggle key="p" size="practice" defaultPressed aria-label="Metronome, on">
          <MetronomeIcon aria-hidden />
        </Toggle>,
      ],
      ['Group', <ViewGroup key="s" />],
      ['Group disabled', <ViewGroup key="sd" disabled />],
      ['Icons', <IconGroup key="i" />],
      ['Vertical', <VerticalGroup key="v" />],
    ]}
  />
)

/** Every state in Dark and Light (the G2 board and visual baseline). */
export const AllStates: Story = { render: Gallery, globals: BOTH_THEMES }
export const AllStatesIncreasedContrast: Story = {
  render: Gallery,
  globals: BOTH_THEMES_MORE_CONTRAST,
}
export const Stage: Story = { render: Gallery, globals: { appearance: 'stage' } }
