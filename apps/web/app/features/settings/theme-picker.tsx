import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { CheckIcon } from 'lucide-react'
import { appearanceLabel } from '@/lib/appearance'
import { cn } from '@/lib/utils'

// Settings → Display & practice, Theme (27 §3.9): each theme as a small picture of the practice
// screen in that theme's own tokens (a `data-appearance` subtree, 26 §2), its name under it. Follow
// my device is both, cut on a slant, and stands between the two. The chosen one has the 1.5 px ink
// edge and a check (26 §4.5).

export type ThemeChoice = 'light' | 'system' | 'dark'
const THEMES: readonly ThemeChoice[] = ['light', 'system', 'dark']

const CHORDS = [
  { x: 14, size: 22, chord: 'Am' },
  { x: 88, size: 13, chord: 'F' },
  { x: 152, size: 13, chord: 'C' },
]
const STRINGS = [50, 57, 64, 71, 78, 85]
const FRETS = [
  { x: 34, y: 50, fret: '8' },
  { x: 62, y: 57, fret: '5' },
  { x: 98, y: 64, fret: '7' },
  { x: 126, y: 57, fret: '6' },
  { x: 162, y: 50, fret: '5' },
  { x: 184, y: 57, fret: '8' },
]
const WAVE = [3, 6, 9, 5, 8, 11, 7, 4, 9, 12, 8, 5, 10, 7, 4, 8, 11, 6, 9, 5, 7, 3]

/** The practice screen in little: the chord line, a tab with its current bar, Play and the map. */
function PracticePicture({
  appearance,
  className,
}: {
  appearance: 'light' | 'dark'
  className?: string
}) {
  return (
    <svg
      aria-hidden
      data-appearance={appearance}
      viewBox="0 0 200 125"
      preserveAspectRatio="xMidYMid slice"
      className={cn('absolute inset-0 size-full font-reading font-medium', className)}
    >
      <rect width="200" height="125" className="fill-background" />
      {CHORDS.map(({ x, size, chord }) => (
        <text
          key={chord}
          x={x}
          y="33"
          fontSize={size}
          className={x === 14 ? 'fill-foreground' : 'fill-muted-foreground'}
        >
          {chord}
        </text>
      ))}
      <rect x="14" y="44" width="66" height="47" className="fill-bar-current" />
      {STRINGS.map((y) => (
        <rect key={y} x="14" y={y - 0.4} width="186" height="0.8" className="fill-staff" />
      ))}
      {[14, 80, 144].map((x) => (
        <rect key={x} x={x - 0.4} y="50" width="0.8" height="35" className="fill-staff" />
      ))}
      <rect x="14" y="91" width="66" height="1.5" className="fill-score-playhead" />
      {FRETS.map(({ x, y, fret }) => (
        <g key={x}>
          <rect
            x={x - 4}
            y={y - 4}
            width="8"
            height="8"
            className={x < 80 ? 'fill-bar-current' : 'fill-background'}
          />
          <text x={x} y={y + 3.2} fontSize="9" textAnchor="middle" className="fill-ink">
            {fret}
          </text>
        </g>
      ))}
      <rect x="47" y="45" width="1.8" height="45" rx="0.9" className="fill-score-playhead" />
      <circle cx="23" cy="109" r="8" className="fill-primary" />
      <path d="M20.8 105.4v7.2l5.8-3.6z" className="fill-primary-foreground" />
      {WAVE.map((height, index) => (
        <rect
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
          key={index}
          x={42 + index * 7}
          y={109 - height / 2}
          width="3"
          height={height}
          rx="1.5"
          className={index < 5 ? 'fill-foreground' : 'fill-waveform-peak'}
        />
      ))}
    </svg>
  )
}

export function ThemePicker({
  value,
  onChange,
  labelledBy,
  describedBy,
}: {
  value: ThemeChoice
  onChange: (value: ThemeChoice) => void
  labelledBy: string
  describedBy: string
}) {
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      value={value}
      onValueChange={(next) => onChange(next as ThemeChoice)}
      className="grid grid-cols-3 gap-3 sm:gap-4"
    >
      {THEMES.map((theme) => (
        // The focus outline goes round the picture alone, not its name.
        <Radio.Root
          key={theme}
          value={theme}
          className="group/theme relative flex cursor-pointer flex-col gap-2 text-left outline-none before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:aspect-[8/5] before:rounded-panel focus-visible:before:outline-(length:--focus-width) focus-visible:before:outline-offset-2 focus-visible:before:outline-ring focus-visible:before:outline-solid"
        >
          <span
            data-slot="theme-picture"
            className="relative block aspect-[8/5] w-full overflow-hidden rounded-panel after:absolute after:inset-0 after:rounded-panel after:inset-ring after:inset-ring-border-strong after:transition-shadow after:duration-(--duration-fast) after:ease-standard group-hover/theme:after:inset-ring-edge group-data-checked/theme:after:inset-ring-[1.5px] group-data-checked/theme:after:inset-ring-selected"
          >
            <PracticePicture appearance={theme === 'dark' ? 'dark' : 'light'} />
            {theme === 'system' && (
              <PracticePicture
                appearance="dark"
                className="[clip-path:polygon(58%_0,100%_0,100%_100%,42%_100%)]"
              />
            )}
          </span>
          <span className="flex w-full items-start justify-between gap-1 text-label text-muted-foreground transition-colors duration-(--duration-fast) ease-standard group-hover/theme:text-foreground group-data-checked/theme:text-foreground">
            {appearanceLabel(theme)}
            <Radio.Indicator className="grid h-5 shrink-0 place-items-center">
              <CheckIcon aria-hidden className="size-4 stroke-2" />
            </Radio.Indicator>
          </span>
        </Radio.Root>
      ))}
    </RadioGroup>
  )
}
