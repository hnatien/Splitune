import { createFileRoute } from '@tanstack/react-router'
import { Home } from '@/features/marketing/home'

// Home (27 §3.1), its prices rendered on the server. The loader sits in every page's entry chunk
// (10 §9), so it loads the billing client when it runs; prices that fail leave the rest of the page.
export const Route = createFileRoute('/_marketing/')({
  loader: async ({ context }) => {
    const billing = await import('@/features/billing/plans')
    await context.queryClient.prefetchQuery(billing.plansQuery)
  },
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Home signedIn={Boolean(me)} />
}
