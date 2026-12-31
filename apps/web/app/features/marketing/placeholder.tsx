import { cn } from '@/lib/utils'
import { SITE, Strings, WayIn } from './site'

// A public page that is still to be written (27 §3.2): its name, what it will hold and the way in.

const PLATES = {
  teal: 'bg-plate-teal',
  violet: 'bg-plate-violet',
  lime: 'bg-plate-lime',
  sand: 'bg-plate-sand',
  sky: 'bg-plate-sky',
  pink: 'bg-plate-pink',
} as const

export function Placeholder({
  title,
  body,
  plate,
  signedIn,
}: {
  title: string
  body: string
  plate: keyof typeof PLATES
  signedIn: boolean
}) {
  return (
    <div className={cn(SITE, 'flex flex-col items-start pt-14 pb-20 sm:pt-20 sm:pb-28')}>
      <h1 className="text-show text-balance">{title}</h1>
      <p className="mt-6 max-w-[42ch] text-deck text-pretty text-muted-foreground">{body}</p>
      <WayIn signedIn={signedIn} className="mt-9" />
      <div className={cn('mt-14 w-full overflow-hidden rounded-tile py-8 sm:mt-20', PLATES[plate])}>
        <Strings className="h-40 sm:h-64" phase={title.length} />
      </div>
    </div>
  )
}
