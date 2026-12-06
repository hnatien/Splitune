import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import type * as React from 'react'
import { useState } from 'react'

// Feature stories render screens the way the app does: inside a router (links, search params)
// with a Query cache seeded from fixtures, so nothing reaches the network. A query left unseeded
// fails against Storybook's own server, which is how the error states are shown.
export function AppStory({
  children,
  path = '/',
  seed,
}: {
  children: React.ReactNode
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
      routeTree: createRootRoute({ component: () => <>{children}</> }),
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
