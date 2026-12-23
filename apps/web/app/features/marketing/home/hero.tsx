import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SITE, WayIn } from '../page-kit'
import { ASIDE } from './layout'
import { SongSplit } from './song-split'

// What Splitune does to a song (27 §3.1): the claim on the left, the way in on the right, and the
// song itself across the whole column under them, all in the first screen, on a laptop's short one too.
export function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section
      aria-labelledby="home-title"
      className={cn(
        SITE,
        'overflow-x-clip pt-8 pb-20 sm:pt-16 sm:[@media(max-height:52rem)]:pt-9 sm:pb-28',
      )}
    >
      <div className="flex flex-col gap-x-16 gap-y-5 sm:gap-y-6 lg:flex-row lg:items-end lg:justify-between">
        <h1 id="home-title" className="shrink-0 text-show">
          {m['home.headline_1']()} <br />
          {m['home.headline_2']()}
        </h1>
        <div className={cn('flex flex-col items-start gap-5 sm:gap-6 lg:pb-2', ASIDE)}>
          <p className="max-w-[40ch] text-deck text-pretty text-muted-foreground">
            {m['home.subhead']()}
          </p>
          <WayIn signedIn={signedIn} />
        </div>
      </div>
      <div className="mt-9 sm:mt-16 sm:[@media(max-height:52rem)]:mt-10">
        <SongSplit />
      </div>
    </section>
  )
}
