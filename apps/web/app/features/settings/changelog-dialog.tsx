import { XIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@/ui/dialog'
import { releases } from './changelog-content'

// The changelog (27 §3.9): a dialog over Settings, opened by the button it is given. The title
// stays while the releases scroll under it, newest first, a hairline between two.

// The day is a date, not a moment: UTC keeps it the same for every reader.
const RELEASE_DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export function ChangelogDialog({ trigger }: { trigger: React.ReactElement }) {
  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogContent
        data-slot="changelog"
        className="flex max-h-[min(40rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        {/* Close comes before the list, so it has the focus when the dialog opens. */}
        <div className="flex shrink-0 items-center justify-between gap-3 py-3 pr-3 pl-6">
          <DialogTitle>{m['changelog.title']()}</DialogTitle>
          <DialogClose
            render={<Button variant="quiet" size="icon" aria-label={m['system.close']()} />}
          >
            <XIcon aria-hidden />
          </DialogClose>
        </div>
        <div
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the keys scroll the list once it is long
          tabIndex={0}
          className="min-h-0 overflow-y-auto px-6 pb-6 focus-visible:-outline-offset-2"
        >
          {releases().map((release) => (
            <article
              key={release.version}
              aria-labelledby={`release-${release.version}`}
              className="flex flex-col gap-3 border-t border-border py-5 last:pb-0"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3 id={`release-${release.version}`} className="text-title tabular-nums">
                  {release.version}
                </h3>
                <time dateTime={release.date} className="text-body-sm text-muted-foreground">
                  {RELEASE_DATE.format(new Date(release.date))}
                </time>
              </div>
              <p className="text-pretty">{release.intro}</p>
              <ul className="flex list-disc flex-col gap-2 pl-5 text-pretty text-muted-foreground marker:text-faint-foreground">
                {release.changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
