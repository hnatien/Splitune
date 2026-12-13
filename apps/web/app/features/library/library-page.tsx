import { type LibrarySong, LibrarySort, LibraryStatusFilter } from '@splitune/contracts'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronDownIcon, MusicIcon, SearchIcon, SearchXIcon, XIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { z } from 'zod'
import { m } from '@/lib/i18n'
import { INSTRUMENTS, type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { useMediaQuery } from '@/lib/use-media-query'
import { useOnline } from '@/lib/use-online'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { EmptyState } from '@/ui/empty-state'
import { Input } from '@/ui/input'
import { InlineError } from '@/ui/status-message'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { WorkerStatus } from '@/ui/worker-status'
import { ADD_SONG_KEY, useOpenAddSong } from '../import/add-song-state'
import { isUploading, useUploads } from '../import/upload-store'
import { AddSongTile } from './add-song-tile'
import { LeadSong } from './lead-song'
import { useLibraryProgress } from './library-progress'
import { LibrarySkeleton, SongsSkeleton } from './library-skeleton'
import { type LibraryFilters, libraryQuery, workerStatusQuery } from './queries'
import { RevisitList } from './revisit-list'
import { SongRow } from './song-row'
import { cardStatus, isInProgress, type SongNeed, songNeed } from './song-status'
import { SongTile } from './song-tile'
import { returningSong } from './song-transition'
import { useGlide } from './use-glide'
import { WeekStrip } from './week-strip'

type Song = z.infer<typeof LibrarySong>
type Sort = z.infer<typeof LibrarySort>
type StatusFilter = z.infer<typeof LibraryStatusFilter>

export type LibrarySearch = LibraryFilters

const ALL = 'all'
/** From this many songs the list gets its toolbar: fewer fit on one screen with nothing to find. */
const TOOLBAR_FROM = 7

/** The songs that can't be played yet, above the shelf: what waits for the learner comes first. */
const QUEUES: { need: SongNeed; title: () => string }[] = [
  { need: 'needs_you', title: () => m['library.group_needs_you']() },
  { need: 'getting_ready', title: () => m['library.group_getting_ready']() },
]

/** The library draws itself in once per visit to the app, not each time the learner comes back. */
let opened = false

function sortLabel(sort: Sort): string {
  if (sort === 'added') return m['library.sort_added']()
  if (sort === 'title') return m['library.sort_title']()
  return m['library.sort_last_practised']()
}

function statusLabel(status: StatusFilter | undefined): string {
  switch (status) {
    case 'ready':
      return m['library.status.ready']()
    case 'partial':
      return m['library.status.partial']()
    case 'analysing':
      return m['library.filter_analysing']()
    case 'failed':
      return m['library.status.failed']()
    default:
      return m['library.filter_all']()
  }
}

// Library (27 §3.5): the title with the week beside it, the song on the stand (the one practised
// last, its waveform and the page's one filled control), clips worth a revisit, then the songs.
// Those that can't be played yet are rows (Needs you, Getting ready); the rest are covers on a
// shelf, five across on a wide screen and two on a phone, 24 at a time, closing with the place for
// the next song. In its usual order the shelf leaves out the song on the stand, which would be its
// first. The toolbar (instrument, title search, what to show and the sort, all in the URL and each
// naming its current value) appears once there is something to find: from seven songs, or while a
// filter is on. The instrument choices are the parts the library's songs have (29 §5). When songs
// are sorted, filtered, added or become ready, each travels to its new place (useGlide).
export function LibraryPage({ search }: { search: LibrarySearch }) {
  const navigate = useNavigate({ from: '/library' })
  const openAddSong = useOpenAddSong()
  const online = useOnline()
  const wide = useMediaQuery('(min-width: 640px)')
  const songs = useInfiniteQuery({
    ...libraryQuery(search),
    // A new filter or sort keeps the songs on screen until its own arrive.
    placeholderData: keepPreviousData,
    // Rows of songs being analysed refresh themselves; the list catches status changes.
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) =>
        page.items.some((song) => isInProgress(cardStatus(song, false))),
      )
        ? 10_000
        : false,
  })
  // The lead follows the most recently opened song whatever the filters show (the unfiltered first
  // page: the same request when no filter is on). Back from Practice the list is read again, for
  // the place the learner has just stopped.
  const recent = useInfiniteQuery({
    ...libraryQuery({}),
    enabled: songs.isSuccess,
    refetchOnMount: returningSong() ? 'always' : true,
  })
  const loaded = recent.data?.pages[0]?.items ?? []
  const last = loaded.find(
    (song) => song.last_opened_at !== null && songNeed(cardStatus(song, false)) === 'ready',
  )
  const progress = useLibraryProgress(last, loaded)
  const items = songs.data?.pages.flatMap((page) => page.items) ?? []
  const anyWaiting = items.some((song) => isInProgress(cardStatus(song, false)))
  const worker = useQuery({ ...workerStatusQuery, enabled: anyWaiting })
  const workerOffline = anyWaiting && worker.data?.online === false
  const uploads = useUploads((s) => s.items)
  const [query, setQuery] = useState(search.q ?? '')
  useEffect(() => setQuery(search.q ?? ''), [search.q])

  const setSearch = (patch: Partial<LibrarySearch>) =>
    navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true })

  const clearFilters = () => {
    setQuery('')
    void navigate({ search: { sort: search.sort }, replace: true })
  }

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed === (search.q ?? '')) return
    const timer = setTimeout(() => setSearch({ q: trimmed || undefined }), 300)
    return () => clearTimeout(timer)
  })

  const filtered = Boolean(search.q || search.instrument || search.status)
  const count = items.length
  const empty = songs.isSuccess && count === 0 && !filtered

  const [arriving] = useState(() => !opened)
  useEffect(() => {
    opened = true
  }, [])

  const need = (song: Song) => songNeed(cardStatus(song, isUploading(uploads[song.id])))
  const usual = !filtered && (search.sort ?? 'last_practised') === 'last_practised'
  const lists = {
    queues: QUEUES.map((queue) => ({
      ...queue,
      songs: items.filter((song) => need(song) === queue.need),
    })).filter((queue) => queue.songs.length > 0),
    shelf: items.filter((song) => need(song) === 'ready' && !(usual && song.id === last?.id)),
    last,
  }
  const shown = useGlide(
    lists,
    [
      last?.id,
      ...lists.queues.flatMap((queue) => [queue.need, ...queue.songs.map((song) => song.id)]),
      'shelf',
      ...lists.shelf.map((song) => song.id),
    ].join(' '),
  )

  if (songs.isPending && !filtered) return <LibrarySkeleton />

  const tools = filtered || songs.hasNextPage === true || count >= TOOLBAR_FROM
  // Every instrument while more songs can still load or a filter hides some; otherwise the parts
  // its songs have. One instrument alone is nothing to choose between.
  const present =
    filtered || songs.hasNextPage
      ? INSTRUMENTS
      : INSTRUMENTS.filter((value) =>
          items.some((song) => song.instrument === value || song.parts.includes(value)),
        )
  const choices = present.length > 1 || search.instrument ? present : []

  // The place for the next song closes the whole shelf: not a page that has more to load, and not a
  // filtered view, which shows what was asked for.
  const closes = !filtered && !songs.hasNextPage

  const instrument =
    choices.length === 0 ? null : (
      <ToggleGroup
        aria-label={m['library.filter_instrument']()}
        className="flex-wrap"
        value={[search.instrument ?? ALL]}
        onValueChange={(value) => {
          const next = value[0] as InstrumentName | typeof ALL | undefined
          if (next) setSearch({ instrument: next === ALL ? undefined : next })
        }}
      >
        {[ALL, ...choices].map((value) => (
          <ToggleGroupItem key={value} value={value} size="sm">
            {value === ALL ? m['library.filter_all']() : instrumentLabel(value as InstrumentName)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    )

  const showMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="quiet" size="sm" />}>
        {m['library.show']()}: {statusLabel(search.status)}
        <ChevronDownIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{m['library.show']()}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={search.status ?? ALL}
            onValueChange={(value) =>
              setSearch({ status: value === ALL ? undefined : (value as StatusFilter) })
            }
          >
            <DropdownMenuRadioItem value={ALL} closeOnClick>
              {m['library.filter_all']()}
            </DropdownMenuRadioItem>
            {LibraryStatusFilter.options.map((value) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                {statusLabel(value)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const sortMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="quiet" size="sm" />}>
        <span className="sr-only">{m['library.sort_by']()}: </span>
        {sortLabel(search.sort ?? 'last_practised')}
        <ChevronDownIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{m['library.sort_by']()}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={search.sort ?? 'last_practised'}
            onValueChange={(value) =>
              setSearch({ sort: value === 'last_practised' ? undefined : (value as Sort) })
            }
          >
            {LibrarySort.options.map((value) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                {sortLabel(value)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div className="flex flex-col gap-12 max-sm:gap-9">
      <div className="flex flex-col gap-6 max-sm:gap-4">
        <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <h1 className="text-display max-sm:text-readout">{m['library.title']()}</h1>
          {progress.week && <WeekStrip {...progress.week} className="max-sm:w-full" />}
        </header>

        {workerOffline && <WorkerStatus online={false} text={m['analysis.queued_offline']()} />}

        {shown.last && (
          <LeadSong
            key={shown.last.id}
            song={shown.last}
            summary={progress.lead(shown.last)}
            wide={wide}
            draw={arriving}
          />
        )}
      </div>

      {/* Phones keep the songs close to the top: no revisit rows (27 §3.5 Phone). */}
      {wide && progress.revisit.length > 0 && (
        <RevisitList
          clips={progress.revisit}
          renderLink={(clip, { className, children }) => {
            const target = progress.revisit.find((r) => r.id === clip.id)
            return (
              <Link
                to="/songs/$songId/practice"
                params={{ songId: target?.songId ?? '' }}
                search={{ loop: target?.loop, tab: 'progress' }}
                className={className}
              >
                {children}
              </Link>
            )
          }}
        />
      )}

      {empty ? (
        <EmptyState
          className="animate-rise-in"
          icon={<MusicIcon aria-hidden />}
          title={m['library.empty']()}
          // A phone has no page to drop a file on.
          description={wide ? m['library.empty_body']() : m['library.empty_body_phone']()}
          action={
            <Button
              variant="primary"
              size="lg"
              aria-keyshortcuts={ADD_SONG_KEY}
              onClick={() => openAddSong()}
            >
              {m['nav.add_song']()}
            </Button>
          }
          secondaryAction={
            <Link to="/start" className={buttonVariants({ variant: 'quiet', size: 'lg' })}>
              {m['library.try_example']()}
            </Link>
          }
        />
      ) : (
        <section aria-labelledby="songs-title" className="flex flex-col gap-8">
          <h2 id="songs-title" className="sr-only">
            {m['library.songs_heading']()}
          </h2>
          {/* biome-ignore lint/a11y/useSemanticElements: <search> is newer than the Safari 16.4 floor (24 §2) */}
          <div
            role="search"
            className={tools ? 'flex flex-col gap-3 xl:flex-row xl:items-center' : 'hidden'}
          >
            {instrument}
            <div className="flex flex-wrap items-center gap-2 xl:ml-auto xl:flex-nowrap">
              <div className="relative min-w-0 flex-1 max-sm:basis-full sm:max-w-80 xl:w-60 xl:flex-none">
                <SearchIcon
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label={m['library.filter_title']()}
                  placeholder={m['library.filter_title']()}
                  className="pl-10"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1 max-sm:-ml-3 sm:ml-auto">
                {filtered && count > 0 && (
                  <Button variant="quiet" size="sm" onClick={clearFilters}>
                    <XIcon aria-hidden />
                    {m['library.clear_filters']()}
                  </Button>
                )}
                {showMenu}
                {sortMenu}
              </div>
            </div>
          </div>

          {songs.isError && (
            <InlineError
              title={m['library.load_error']()}
              description={m['library.load_error_body']()}
              actions={<Button onClick={() => songs.refetch()}>{m['common.retry']()}</Button>}
            />
          )}

          {songs.isPending ? (
            <SongsSkeleton />
          ) : count === 0 && filtered ? (
            <EmptyState
              className="animate-rise-in"
              icon={<SearchXIcon aria-hidden />}
              title={m['library.no_results_title']()}
              description={m['library.no_results']()}
              action={<Button onClick={clearFilters}>{m['library.clear_filters']()}</Button>}
            />
          ) : (
            <>
              {shown.queues.length > 0 && (
                <div className="grid gap-x-12 gap-y-8 lg:auto-cols-fr lg:grid-flow-col">
                  {shown.queues.map((queue) => (
                    <section
                      key={queue.need}
                      aria-label={queue.title()}
                      data-need={queue.need}
                      className="flex min-w-0 flex-col gap-1"
                    >
                      <h3 className="text-title">{queue.title()}</h3>
                      <ul
                        className={cn(
                          'm-0 grid list-none gap-x-12 p-0',
                          shown.queues.length === 1 && queue.songs.length > 1 && 'lg:grid-cols-2',
                        )}
                      >
                        {queue.songs.map((song) => (
                          <SongRow
                            key={song.id}
                            song={song}
                            workerOffline={workerOffline}
                            unavailable={!online}
                          />
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
              {(shown.shelf.length > 0 || closes) && (
                <section
                  aria-label={m['library.group_ready']()}
                  data-need="ready"
                  className="flex flex-col gap-4"
                >
                  {shown.shelf.length > 0 && (
                    <h3 className="text-title">{m['library.group_ready']()}</h3>
                  )}
                  <ul
                    className={cn(
                      'stagger-children m-0 grid list-none grid-cols-2 gap-x-4 gap-y-7 p-0 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-9 lg:grid-cols-4',
                      // A handful of songs fills its row with larger covers.
                      shown.shelf.length > 3 && 'xl:grid-cols-5',
                    )}
                  >
                    {shown.shelf.map((song, index) => (
                      <SongTile
                        key={song.id}
                        song={song}
                        index={index}
                        enter={arriving}
                        unavailable={!online && cardStatus(song, false).kind !== 'ready'}
                      />
                    ))}
                    {closes && <AddSongTile wide={wide} alone={shown.shelf.length === 0} />}
                  </ul>
                </section>
              )}
            </>
          )}

          {songs.hasNextPage && (
            <Button
              className="self-center"
              loading={songs.isFetchingNextPage}
              onClick={() => songs.fetchNextPage()}
            >
              {m['library.load_more']()}
            </Button>
          )}
        </section>
      )}
    </div>
  )
}
