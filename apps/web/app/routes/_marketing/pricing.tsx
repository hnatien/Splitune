import { createFileRoute } from '@tanstack/react-router'
import { Pricing } from '@/features/marketing/pricing'
import { m } from '@/lib/i18n'

// Pricing (27 §3.2), its prices rendered on the server as Home's are.
export const Route = createFileRoute('/_marketing/pricing')({
  loader: async ({ context }) => {
    const billing = await import('@/features/billing/plans')
    await context.queryClient.prefetchQuery(billing.plansQuery)
  },
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.pricing']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Pricing signedIn={Boolean(me)} />
}
