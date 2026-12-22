import type { Meta, StoryObj } from '@storybook/react-vite'
import { MetronomeIcon, SkipBackIcon, SlidersVerticalIcon } from 'lucide-react'
import { useState } from 'react'
import { expect, fireEvent, fn, userEvent, waitFor, within } from 'storybook/test'
import { COPY, inkEdgeOf, insetRings, rgbOf, sameColour, tokenColour } from './fixtures.ts'
import { CountInIcon } from './icons/index.tsx'
import { LoopBadge } from './loop-badge.tsx'
import { PassControl } from './pass-control.tsx'
import { PedalHud } from './pedal-hud.tsx'
import { SpeedControl } from './speed-control.tsx'
import { expectTargets, StateGrid } from './story-kit.tsx'
import { TransportButton } from './transport-button.tsx'

// The transport's own parts as the s47 direction sets them (§6): the speed, the loop line, the pass
// question and the pedal line. The whole transport is Screens/Practice Transport.
const meta = { title: 'Kit/Transport' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const VIEWPORTS = {
  viewport: {
    options: {
      phone: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
      wide: { name: 'Wide', styles: { width: '1600px', height: '900px' }, type: 'desktop' },
    },
  },
}
const PHONE = { viewport: { value: 'phone', isRotated: false }, pointer: 'coarse' } as const

const WIDE = { viewport: { value: 'wide', isRotated: false } } as const

const SPEED_LABELS = {
  speed: 'Speed',
  decrease: 'Slower',
  increase: 'Faster',
}

/** The speed on its own, from 70 % of 100 BPM. */
function Speed() {
  const [speed, setSpeed] = useState(70)
  return (
    <SpeedControl
      value={speed}
      onValueChange={setSpeed}
      bpm={100}
      compact
      labels={SPEED_LABELS}
      shortcuts={{ decrease: ',', increase: '.' }}
    />
  )
}

/** A helper, which prints its name where there is room, beside a transport key, which never does. */
const Labels = () => (
  <div data-density="practice" className="flex items-center gap-1">
    <TransportButton
      icon={<SkipBackIcon aria-hidden />}
      label="Previous bar"
      showLabel={false}
      shortcut="←"
    />
    <TransportButton
      icon={<CountInIcon aria-hidden />}
      label="Count-in"
      detail="1 bar"
      showLabel="wide"
      shortcut="I"
      pressed
      onPressedChange={fn()}
    />
    <TransportButton
      icon={<SlidersVerticalIcon aria-hidden />}
      label="Mix"
      detail="Your part loud"
      showLabel="wide"
      shortcut="X"
      pressed={false}
      onPressedChange={fn()}
    />
  </div>
)

/** The readout's printed number ("70 %"), without its spoken name. */
const shownSpeed = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getByRole('img', { name: /^Speed: / })
    .querySelector('[aria-hidden]')?.textContent ?? ''

/** A transport control's printed label, beside its icon. */
const printedLabel = (control: HTMLElement) =>
  control.querySelector<HTMLElement>('[data-slot=transport-label]')

/** The speed readout keeps its width from 50 to 100 %, so nothing beside it moves. */
export const NumbersHoldTheirWidth: Story = {
  render: () => <Speed />,
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const readout = canvas.getByRole('img', { name: /^Speed: / })
    const widths = new Set<number>()
    const press = async (name: string, times: number) => {
      for (let i = 0; i < times; i++) {
        await userEvent.click(canvas.getByRole('button', { name }))
        widths.add(readout.getBoundingClientRect().width)
      }
    }
    await press('Faster', 6)
    await waitFor(() => expect(shownSpeed(canvasElement)).toMatch(/^100/))
    await press('Slower', 10)
    await waitFor(() => expect(shownSpeed(canvasElement)).toMatch(/^50/))
    await expect([...widths]).toHaveLength(1)
    const number = readout.querySelector('[aria-hidden] > span') as HTMLElement
    await expect(getComputedStyle(number).fontVariantNumeric).toContain('tabular-nums')
    await expect(
      getComputedStyle(number.nextElementSibling as Element).fontVariantNumeric,
    ).toContain('tabular-nums')
  },
}

/** A press is 5 %, with Shift 1 %. The name states the new speed at once; the number counts to it. */
export const KeyboardSpeed: Story = {
  render: () => <Speed />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Faster' }))
    await expect(canvas.getByRole('img', { name: /^Speed: 75/ })).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Faster' }))
    fireEvent.click(canvas.getByRole('button', { name: 'Slower' }), { shiftKey: true })
    await expect(canvas.getByRole('img', { name: /^Speed: 79/ })).toBeInTheDocument()
    // The number counts up to it; the accessibility check waits for it to settle.
    await waitFor(() => expect(shownSpeed(canvasElement)).toMatch(/^79/))
  },
}

/** Reduced motion: the number is the new speed at once, and never one in between. */
export const SpeedJumpsUnderReducedMotion: Story = {
  render: () => <Speed />,
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const seen = new Set<string>()
    const watch = new MutationObserver(() => seen.add(shownSpeed(canvasElement)))
    watch.observe(canvas.getByRole('img', { name: /^Speed: / }), {
      characterData: true,
      childList: true,
      subtree: true,
    })
    await userEvent.click(canvas.getByRole('button', { name: 'Faster' }))
    await waitFor(() => expect(shownSpeed(canvasElement)).toMatch(/^75/))
    watch.disconnect()
    await expect([...seen]).toEqual([expect.stringMatching(/^75/)])
  },
}

/** At the stand the helpers show their labels beside the icon; the transport keys stay icons. */
export const LabelsAtTheStand: Story = {
  render: Labels,
  globals: { distance: 'stand' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const countIn = printedLabel(canvas.getByRole('button', { name: 'Count-in' }))
    await expect(countIn).toBeVisible()
    await expect(countIn).toHaveTextContent('Count-in1 bar')
    await expect(printedLabel(canvas.getByRole('button', { name: 'Previous bar' }))).toBeNull()
  },
}

/** Wide screens label the helpers at desk distance too; the transport keys stay icons (26 §11). */
export const LabelsWhenWide: Story = {
  render: Labels,
  parameters: VIEWPORTS,
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const name of ['Count-in', 'Mix']) {
      await expect(printedLabel(canvas.getByRole('button', { name }))).toBeVisible()
    }
    await expect(printedLabel(canvas.getByRole('button', { name: 'Previous bar' }))).toBeNull()
  },
}

/** On a phone the question takes its own row above the two answers; nothing overflows. */
export const PhonePassPrompt: Story = {
  render: () => (
    <div data-slot="loop-line" data-density="practice" className="flex w-full min-w-0 py-2">
      <PassControl
        prompting
        className="w-full justify-center"
        question="How was pass 3?"
        labels={{ prompt: COPY.passPrompt, clean: COPY.feltClean, notYet: COPY.notYet }}
        shortcuts={{ clean: 'C', notYet: 'N' }}
        onClean={fn()}
        onNotYet={fn()}
      />
    </div>
  ),
  parameters: { ...VIEWPORTS, layout: 'fullscreen' },
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const line = canvasElement.querySelector<HTMLElement>('[data-slot=loop-line]') as HTMLElement
    await expect(line.getBoundingClientRect().width).toBeLessThanOrEqual(375)
    await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth)
    const prompt = within(line).getByRole('group', { name: 'How was pass 3?' })
    const answers = within(prompt).getAllByRole('button')
    await expectTargets(answers, 48)
    // Nothing inside an answer is cut off either.
    for (const answer of answers) {
      await expect(answer.scrollWidth).toBeLessThanOrEqual(answer.clientWidth + 1)
    }
    const question = prompt.querySelector('[data-slot=pass-question]') as HTMLElement
    // The prompt fades in (26 §10).
    await waitFor(() => expect(question).toBeVisible())
    await expect(question.scrollWidth).toBeLessThanOrEqual(question.clientWidth)
    await expect(question.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      (answers[0] as HTMLElement).getBoundingClientRect().top + 1,
    )
  },
}

/** The readout is the same height before the tempo is known as after, so the transport never
 * moves when the beat arrives. */
export const SameHeightBeforeTheBeat: Story = {
  render: () => (
    <div className="flex items-start gap-6">
      <SpeedControl value={70} onValueChange={fn()} labels={SPEED_LABELS} />
      <SpeedControl value={70} onValueChange={fn()} bpm={100} labels={SPEED_LABELS} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [before, after] = [
      ...canvasElement.querySelectorAll<HTMLElement>('[data-slot=speed-readout]'),
    ] as [HTMLElement, HTMLElement]
    await expect(before.getBoundingClientRect().height).toBe(after.getBoundingClientRect().height)
    // The line under the number is held open by a no-break space: an ordinary space collapses,
    // and the control then grows by a fraction of a pixel wherever the two lines overfill it.
    const line = (readout: HTMLElement) =>
      (readout.querySelector('[data-slot=speed-detail]') as HTMLElement).getBoundingClientRect()
        .height
    await expect(line(before)).toBeGreaterThan(0)
    await expect(line(before)).toBe(line(after))
    await expect(before).not.toHaveTextContent(/BPM/)
    await expect(after).toHaveTextContent(/70\sBPM/)
  },
}

/** The loop line's four states, told apart by edge, icon and words, never by a fill. */
const LoopBadges = () => (
  <StateGrid
    states={[
      [
        'Off',
        <LoopBadge key="off" state="off" detail="tap two bars, or a section">
          No loop
        </LoopBadge>,
      ],
      [
        'Armed',
        <LoopBadge key="armed" state="armed" detail="tap the last bar">
          From bar 5
        </LoopBadge>,
      ],
      [
        'Active',
        <LoopBadge key="active" state="active" detail="pass 3 · rest 1 beat" shortcut="L">
          Bars 5–8 · 70 %
        </LoopBadge>,
      ],
      [
        'Resting',
        <LoopBadge key="resting" state="resting" detail="rest 1 beat">
          Bars 5–8 · 70 %
        </LoopBadge>,
      ],
    ]}
  />
)
export const LoopBadgeStates: Story = {
  render: LoopBadges,
  play: async ({ canvasElement }) => {
    const badge = (state: string) =>
      canvasElement.querySelector<HTMLElement>(
        `[data-slot=loop-badge][data-state=${state}]`,
      ) as HTMLElement
    for (const state of ['off', 'armed', 'active', 'resting']) {
      const box = badge(state).getBoundingClientRect()
      await expect(box.height).toBeGreaterThanOrEqual(48)
      await expect(rgbOf(getComputedStyle(badge(state)).backgroundColor)[3]).toBe(0)
    }
    await expect(inkEdgeOf(badge('active')).width).toBe(1.5)
    await expect(inkEdgeOf(badge('active')).contrast).toBeGreaterThanOrEqual(3)
    await expect(inkEdgeOf(badge('off')).width).toBe(0)
    const armed = getComputedStyle(badge('armed'))
    await expect(armed.borderStyle).toBe('dashed')
    await expect(sameColour(armed.borderTopColor, tokenColour('--selected', badge('armed')))).toBe(
      true,
    )
    await expect(badge('resting').querySelector('.lucide-pause')).not.toBeNull()
    await expect(badge('active').querySelector('kbd')).toBeNull()
  },
}
function NewBest() {
  const [best, setBest] = useState(70)
  return (
    <PassControl
      labels={{ prompt: COPY.passPrompt, clean: COPY.feltClean, notYet: COPY.notYet }}
      best={`Best clean pass: ${best} %`}
      shortcuts={{ clean: 'C', notYet: 'N' }}
      onClean={() => setBest(85)}
      onNotYet={fn()}
    />
  )
}

/** A new best draws a tick before it; the best a song opens with has none. */
export const PassNewBest: Story = {
  render: () => <NewBest />,
  play: async ({ canvasElement }) => {
    const tick = () => canvasElement.querySelector('.lucide-check-draw')
    await expect(tick()).toBeNull()
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Felt clean/ }))
    await waitFor(() => expect(tick()).not.toBeNull())
    await expect(within(canvasElement).getByText('Best clean pass: 85 %')).toBeVisible()
  },
}

const onClean = fn()

/** Inline, a pass waiting for its answer shows the question before the pair and names the group.
 * Neither answer is filled: Play stays the one filled control. */
export const PassPrompting: Story = {
  render: () => (
    <PassControl
      prompting
      question="How was pass 2?"
      labels={{ prompt: COPY.passPrompt, clean: COPY.feltClean, notYet: COPY.notYet }}
      best={COPY.bestTempo}
      shortcuts={{ clean: 'C', notYet: 'N' }}
      onClean={onClean}
      onNotYet={fn()}
    />
  ),
  play: async ({ canvasElement }) => {
    onClean.mockClear()
    const group = within(canvasElement).getByRole('group', { name: 'How was pass 2?' })
    await expect(group).toHaveAttribute('data-prompting')
    // The question fades in (26 §10), in place of the best tempo.
    await waitFor(() => expect(group.querySelector('[data-slot=pass-question]')).toBeVisible())
    await expect(within(group).queryByText(COPY.bestTempo)).toBeNull()
    const answers = within(group).getAllByRole('button')
    // Left means again, right means go: Not yet before Felt clean, as the pedal reads them.
    await expect(answers[0]).toHaveAccessibleName(/^Not yet/)
    await expect(answers[1]).toHaveAccessibleName(/^Felt clean/)
    await expect(answers.map((answer) => answer.getAttribute('aria-keyshortcuts'))).toEqual([
      'N',
      'C',
    ])
    await expectTargets(answers, 48)
    for (const answer of answers) {
      await expect(rgbOf(getComputedStyle(answer).backgroundColor)[3]).toBe(0)
    }
    await userEvent.click(within(group).getByRole('button', { name: /Felt clean/ }))
    await expect(onClean).toHaveBeenCalledTimes(1)
  },
}

/** A hidden slot: the pair keeps its room, out of the pointer's and the keyboard's reach. */
export const PassSlotReserved: Story = {
  render: () => (
    <PassControl
      className="invisible"
      inert
      labels={{ prompt: COPY.passPrompt, clean: COPY.feltClean, notYet: COPY.notYet }}
      onClean={fn()}
      onNotYet={fn()}
    />
  ),
  play: async ({ canvasElement }) => {
    const pass = canvasElement.querySelector<HTMLElement>('[data-slot=pass-control]')
    await expect(pass).not.toBeVisible()
    await expect(pass).toHaveAttribute('inert')
    await expect(pass?.getBoundingClientRect().width).toBeGreaterThan(0)
    await expect(within(canvasElement).queryByRole('button', { name: /Felt clean/ })).toBeNull()
  },
}

/** Phones may show the answers as icons; their names stay the words. */
export const PassCompact: Story = {
  render: () => (
    <PassControl
      compact
      labels={{ prompt: COPY.passPrompt, clean: COPY.feltClean, notYet: COPY.notYet }}
      onClean={fn()}
      onNotYet={fn()}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expectTargets(
      [
        canvas.getByRole('button', { name: COPY.notYet }),
        canvas.getByRole('button', { name: COPY.feltClean }),
      ],
      48,
    )
  },
}

function HudDemo() {
  const [sequence, setSequence] = useState(1)
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <div data-slot="status-row" className="flex h-12 items-center justify-between gap-3">
        <button type="button" onClick={() => setSequence(sequence + 1)}>
          Again
        </button>
        <PedalHud message="Loop bars 5–8" source="Key 4" sequence={sequence} />
      </div>
      <div
        data-slot="notation"
        className="grid h-40 place-items-center rounded-media bg-paper text-caption text-faint-foreground"
      >
        Notation
      </div>
    </div>
  )
}

/** One quiet line, "Key 4 · Loop bars 5–8", on --raised with a hairline, outside the music. Each
 * press pops it in again, even with the same text. */
export const PedalHudLine: Story = {
  render: () => <HudDemo />,
  globals: { appearance: 'light' },
  play: async ({ canvasElement }) => {
    const hud = () => canvasElement.querySelector<HTMLElement>('[data-slot=pedal-hud]')
    await waitFor(() => expect(hud()).toHaveAttribute('data-visible'))
    const line = hud()?.firstElementChild as HTMLElement
    await expect(line).toHaveTextContent('Key 4·Loop bars 5–8')
    await expect(line.offsetHeight).toBe(32)
    await expect(
      sameColour(getComputedStyle(line).backgroundColor, tokenColour('--raised', line)),
    ).toBe(true)
    await expect(
      insetRings(line).some((ring) => sameColour(ring.colour, tokenColour('--border', line))),
    ).toBe(true)
    await expect(getComputedStyle(hud() as HTMLElement).position).toBe('static')
    const notation = canvasElement.querySelector('[data-slot=notation]') as HTMLElement
    await expect(line.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      notation.getBoundingClientRect().top,
    )
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Key 4 · Loop bars 5–8',
    )
    const first = hud()
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Again' }))
    await waitFor(() => expect(hud()).not.toBe(first))
    await expect(hud()).toHaveTextContent('Loop bars 5–8')
  },
}
/** The pedal's two meanings after a looped pass, as the HUD names them. */
export const PedalHudPedal: Story = {
  render: () => (
    <PedalHud
      message="Play"
      source="Right pedal"
      sequence={1}
      icon={<MetronomeIcon aria-hidden />}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot=pedal-hud]')).toHaveAttribute('data-visible'),
    )
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent('Right pedal · Play')
  },
}
