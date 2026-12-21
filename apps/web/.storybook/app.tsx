import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  useLocation,
} from '@tanstack/react-router'
import type * as React from 'react'
import { useState } from 'react'

// Feature stories render screens the way the app does: inside a router (links, search params)
// with a Query cache seeded from fixtures, so nothing reaches the network. A query left unseeded
// fails against Storybook's own server, which is how the error states are shown. A story that
// moves between screens (Practice and the Fix page, 12 §4) passes `pages`, which picks the screen
// for the address the router is at.
export interface StoryLocation {
  pathname: string
  search: Record<string, unknown>
}

export function AppStory({
  children,
  pages,
  path = '/',
  seed,
}: {
  children?: React.ReactNode
  pages?: (location: StoryLocation) => React.ReactNode
  path?: string
  seed?: (client: QueryClient) => void
}) {
  const [client] = useState(() => {
    // Stories have no API: a polling query (the library every 10 s while a song is analysed, a
    // tile every 5 s) would fail and swap the seeded screen for its error state partway through a
    // slow run. TanStack Query polls only while the window counts as focused.
    focusManager.setFocused(false)
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    })
    seed?.(queryClient)
    return queryClient
  })
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({
        component: () => (pages ? <Pages pages={pages} /> : children),
      }),
      history: createMemoryHistory({ initialEntries: [path] }),
      context: { queryClient: client },
    }),
  )
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

function Pages({ pages }: { pages: (location: StoryLocation) => React.ReactNode }) {
  const { pathname, search } = useLocation()
  return <>{pages({ pathname, search: search as Record<string, unknown> })}</>
}
