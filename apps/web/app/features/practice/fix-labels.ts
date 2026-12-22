import { m } from '@/lib/i18n'

/** The bar as the UI names it (1-based; the pickup by name). */
export const barLabel = (bar: number) => (bar < 0 ? m['practice.pickup']() : String(bar + 1))

/** "Bar 7", "Bars 7–8" or "Pickup": where something is, as a label. */
export const whereLabel = (bar: number, endBar: number = bar) =>
  endBar > bar
    ? m['fix.bars']({ bars: `${barLabel(bar)}–${barLabel(endBar)}` })
    : bar < 0
      ? m['practice.pickup']()
      : m['practice.bar']({ bar: barLabel(bar) })

/** "bar 7", "bars 7–8" or "the pickup": the same inside a sentence. */
export const whereText = (bar: number, endBar: number = bar) =>
  endBar > bar
    ? m['fix.where_bars']({ bars: `${barLabel(bar)}–${barLabel(endBar)}` })
    : bar < 0
      ? m['fix.where_pickup']()
      : m['fix.where_bar']({ bar: barLabel(bar) })
