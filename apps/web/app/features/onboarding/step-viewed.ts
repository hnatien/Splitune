import { useEffect } from 'react'
import { analytics } from '@/lib/analytics'
import type { InstrumentName } from '@/lib/instruments'

/** The funnel event each onboarding step sends (16 §2). The level is asked in Settings only. */
export function useStepViewed(
  step: 'instrument' | 'song' | 'loop' | 'save',
  instrument: InstrumentName | null,
  when = true,
) {
  useEffect(() => {
    if (when) analytics.track('onboarding_step_viewed', { step, instrument, level: null })
  }, [step, instrument, when])
}
