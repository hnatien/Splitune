import { createFileRoute, Outlet, useSearch } from '@tanstack/react-router'
import { LibraryHome } from '@/features/library/library-home'
import { LibrarySkeleton } from '@/features/library/library-skeleton'

// The library stays mounted under Settings, which is a dialog over it (27 §3.9): opening and
// closing it keeps the songs, their filters and the scroll. data-only SSR (10 §1).
export const Route = createFileRoute('/_app/_home')({
  ssr: 'data-only',
  pendingComponent: LibrarySkeleton,
  component: Home,
})

function Home() {
  const search = useSearch({ from: '/_app/_home/library', shouldThrow: false })
  return (
    <LibraryHome search={search}>
      <Outlet />
    </LibraryHome>
  )
}
