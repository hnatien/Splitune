import { m } from '@/lib/i18n'
import { Skeleton } from '@/ui/skeleton'

// Library loading state (27 §4): the final layout in skeleton form, so nothing moves when the
// songs arrive: the title, the song on the stand (its cover beside the title, the waveform and the
// 48 px button), a heading and the shelf's covers. Its own module: route pending components are
// not code-split, so this must not pull in the library screen.

/** Covers in the shelf's grid (a first visit to a filtered view keeps the toolbar and shows these). */
export function SongsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div aria-hidden className="flex min-h-6 items-center">
        <Skeleton className="h-4 w-36" />
      </div>
      <ul
        aria-busy="true"
        aria-label={m['library.loading']()}
        className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-7 p-0 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-9 lg:grid-cols-4 xl:grid-cols-5"
      >
        {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((key) => (
          <li key={key} className="flex flex-col gap-3">
            <Skeleton className="aspect-square w-full rounded-cover" />
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function LibrarySkeleton() {
  return (
    <div className="flex flex-col gap-12 max-sm:gap-9">
      <div className="flex flex-col gap-6 max-sm:gap-4">
        <h1 className="text-display max-sm:text-readout">{m['library.title']()}</h1>
        <div
          aria-hidden
          data-slot="lead-skeleton"
          className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-5 rounded-dialog bg-panel p-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-x-7 sm:p-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-x-9"
        >
          <Skeleton className="aspect-square w-full rounded-cover sm:row-span-3" />
          <div className="flex flex-col gap-2.5 max-sm:self-center">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Skeleton className="h-20 w-full max-sm:col-span-full sm:self-end" />
          <Skeleton className="h-12 w-48 rounded-full max-sm:col-span-full max-sm:w-full sm:self-end" />
        </div>
      </div>
      <SongsSkeleton />
    </div>
  )
}
