import { Instrument, LibrarySort, LibraryStatusFilter } from '@splitune/contracts'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { libraryQuery } from '@/features/library/queries'
import { m } from '@/lib/i18n'

// Library (27 §3.5), the app's home. data-only SSR (10 §1). `?add=` opens Add song over it
// (27 §1); the app shell reads it. The page itself is drawn by `_home`, which Settings shares.
const Search = z.object({
  q: z.string().trim().min(1).max(200).optional().catch(undefined),
  instrument: Instrument.optional().catch(undefined),
  status: LibraryStatusFilter.optional().catch(undefined),
  sort: LibrarySort.optional().catch(undefined),
  add: z.enum(['file', 'link', 'record']).optional().catch(undefined),
})

export const Route = createFileRoute('/_app/_home/library')({
  validateSearch: Search,
  loaderDeps: ({ search: { q, instrument, status, sort } }) => ({ q, instrument, status, sort }),
  loader: ({ context, deps }) => context.queryClient.prefetchInfiniteQuery(libraryQuery(deps)),
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['library.title']() }) }] }),
  component: () => null,
})
