import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { BillingSettings } from '@/features/billing/billing-settings'
import { m } from '@/lib/i18n'

// Billing (27 §3.9, §3.10): the plan, what it includes and what happens next, changing and
// cancelling it, and its history. `?checkout=` is the mock checkout's return state.
export const Route = createFileRoute('/_app/_home/settings/billing')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['settings.billing']() }) }] }),
  validateSearch: z.object({
    checkout: z.enum(['success', 'cancelled']).optional().catch(undefined),
  }),
  component: Billing,
})

function Billing() {
  const { me } = Route.useRouteContext()
  const { checkout } = Route.useSearch()
  return <BillingSettings me={me} checkout={checkout} />
}
