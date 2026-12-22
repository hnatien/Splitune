import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { PlansPage } from '@/features/billing/plans-page'
import { BareShell } from '@/features/shell/bare-shell'
import { m } from '@/lib/i18n'

// Plans (27 §3.10): moving up or down, opened from Settings → Billing. `?checkout=cancelled` is the
// mock checkout's way back.
export const Route = createFileRoute('/plans')({
  validateSearch: z.object({ checkout: z.enum(['cancelled']).optional().catch(undefined) }),
  beforeLoad: ({ context, location }) => {
    if (!context.me) throw redirect({ to: '/auth/sign-in', search: { next: location.href } })
    return { me: context.me }
  },
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['plan.plans_title']() }) }] }),
  component: Plans,
})

function Plans() {
  const { me } = Route.useRouteContext()
  const { checkout } = Route.useSearch()
  return (
    <BareShell wide back={{ to: '/settings/billing', label: m['plan.back_to_billing']() }}>
      <PlansPage me={me} checkout={checkout} />
    </BareShell>
  )
}
