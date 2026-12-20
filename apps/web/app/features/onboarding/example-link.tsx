import type { Instrument } from '@splitune/contracts'
import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import type { z } from 'zod'
import { primeAudio } from '@/lib/audio-unlock'

/**
 * "Try an example song" wherever it appears (27 §3.3): a link to /start whose press also opens
 * the audio, so the example's first loop plays without another action. `instrument` opens that
 * part's example (Instruments).
 */
export function ExampleLink({
  className,
  children,
  instrument,
  'aria-label': label,
}: {
  className?: string
  children: React.ReactNode
  instrument?: z.infer<typeof Instrument>
  'aria-label'?: string
}) {
  return (
    <Link
      to="/start"
      search={instrument ? { instrument } : {}}
      className={className}
      aria-label={label}
      onClick={primeAudio}
    >
      {children}
    </Link>
  )
}
