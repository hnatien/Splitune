import { useDisplay } from '@/lib/display-store'
import { useMediaQuery } from '@/lib/use-media-query'

/** Whether motion is reduced, by the learner's own setting or the system's (26 §10). */
export function useStill(): boolean {
  const motion = useDisplay((s) => s.motion)
  const system = useMediaQuery('(prefers-reduced-motion: reduce)', false)
  return motion === 'reduce' || (motion === 'system' && system)
}
