import { Slider as SliderPrimitive } from '@base-ui/react/slider'
import { cn } from '@/lib/utils'

/**
 * `.range` (doc 26 §12.1): horizontal, vertical (faders) and range (loop A/B) on Base UI Slider.
 * Always paired with a NumberField or steppers (WCAG 2.5.7). A 6 px pill track whose only boundary
 * is its 1 px --edge (≥ 3:1), filled with the ink up to the value; each thumb is a control-size box
 * (44 browse, 48 practice: the target, §8) painting a 20 px ink knob that grows while dragged.
 * With a mouse only the knob itself is grabbed (its `before`): a press beside it falls through the
 * clear part of the box to the track, so the value goes where the pointer is.
 * Focus lands on the thumb's hidden input, so the thumb draws the ink outline round the knob while
 * its input has keyboard focus. Disabled turns the fill and knob to --edge and --faint-foreground.
 * Page Up/Down move by `largeStep` (10).
 */
function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  largeStep = 10,
  thumbLabels,
  size = 'default',
  ...props
}: SliderPrimitive.Root.Props & {
  /** Accessible name per thumb, e.g. ["Loop start", "Loop end"]; one name for a single thumb. */
  thumbLabels: string[]
  /** `small`: a 14 px knob on a 4 px track, inside a capsule (the transport's volume). */
  size?: 'default' | 'small'
}) {
  const values = Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min]

  return (
    <SliderPrimitive.Root
      className={cn(
        'data-horizontal:w-full data-vertical:h-full',
        size === 'small'
          ? '[--knob:0.875rem] [--track:0.25rem]'
          : '[--knob:1.25rem] [--track:0.375rem]',
        className,
      )}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      largeStep={largeStep}
      // The knob's centre is the value, so the fill ends under it: at the minimum there is none
      // (a muted volume showed a stub of fill). The control is padded by half the thumb's box, so
      // the box, the target, never leaves it; Base UI takes that padding out of a press.
      thumbAlignment="center"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex min-h-control w-full touch-none items-center select-none data-horizontal:px-[calc(var(--control-size)/2)] data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:min-w-control data-vertical:flex-col data-vertical:py-[calc(var(--control-size)/2)]">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow rounded-full bg-hover inset-ring inset-ring-edge select-none data-horizontal:h-(--track) data-horizontal:w-full data-vertical:h-full data-vertical:w-(--track)"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="rounded-full bg-signal select-none data-horizontal:h-full data-vertical:w-full data-disabled:bg-edge"
          />
          {values.map((_, index) => (
            <SliderPrimitive.Thumb
              data-slot="slider-thumb"
              // Thumbs are positional; their order never changes.
              // biome-ignore lint/suspicious/noArrayIndexKey: one thumb per value index
              key={index}
              aria-label={thumbLabels[index] ?? thumbLabels[0]}
              className="block size-control shrink-0 rounded-full border-[calc((var(--control-size)-var(--knob))/2)] border-transparent bg-signal bg-clip-padding transition-transform duration-(--duration-fast) ease-standard select-none has-focus-visible:outline-(length:--focus-width) has-focus-visible:outline-offset-[calc(2px-(var(--control-size)-var(--knob))/2)] has-focus-visible:outline-ring has-focus-visible:outline-solid data-disabled:bg-faint-foreground data-dragging:scale-110 pointer-fine:pointer-events-none pointer-fine:before:pointer-events-auto pointer-fine:before:absolute pointer-fine:before:inset-0 pointer-fine:before:rounded-full"
            />
          ))}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
