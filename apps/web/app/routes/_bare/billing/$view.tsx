import { createFileRoute, notFound } from '@tanstack/react-router'
import { MockCheckout } from '@/features/billing/mock-checkout'
import { m } from '@/lib/i18n'

// Mock checkout (27 §3.10, 25 §2) at /billing/mock-checkout, its own small chunk (10 §9). Its
// session belongs to the account that opened it; anyone else (or a signed-out visitor) gets the
// expired-link state. The mock portal is Settings → Billing itself, so no other view is served.
export const Route = createFileRoute('/_bare/billing/$view')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['billing.checkout_title']() }) }] }),
  component: Billing,
})

function Billing() {
  const { view } = Route.useParams()
  if (view !== 'mock-checkout') throw notFound()
  const search: { session?: unknown } = Route.useSearch()
  return <MockCheckout session={typeof search.session === 'string' ? search.session : ''} />
}
