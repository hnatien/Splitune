import { QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'
import { navigationTypes } from './features/library/song-transition'
import { isCurrent } from './features/shell/paths'
import { routeTree } from './routeTree.gen'
import { NONCE_HEADER } from './server/headers.ts'

export type RouterContext = { queryClient: QueryClient }

// The CSP nonce app/server.ts generated for this document (none in the browser).
const documentNonce = createIsomorphicFn()
  .server(() => getRequestHeader(NONCE_HEADER))
  .client(() => undefined)

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
  })
  const nonce = documentNonce()
  // Settings opens over the library, whose scroll stays where it is on the way in and out (27 §3.9).
  let leavingSettings = false
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: ({ location }) =>
      !isCurrent(location.pathname, '/settings') &&
      !(leavingSettings && location.pathname === '/library'),
    defaultPreload: 'intent',
    defaultViewTransition: { types: navigationTypes },
    ...(nonce ? { ssr: { nonce } } : {}),
  })
  router.subscribe('onBeforeLoad', ({ fromLocation }) => {
    leavingSettings = isCurrent(fromLocation?.pathname ?? '', '/settings')
  })
  setupRouterSsrQueryIntegration({ router, queryClient })
  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
