import { createFileRoute, Outlet } from '@tanstack/react-router'
import { AuthShell } from '@/features/auth/auth-shell'

export const Route = createFileRoute('/_auth')({
  // The plans under the form (27 §3.4): asked for early but not awaited, so the form never waits
  // for the prices; the billing client loads with them.
  loader: ({ context }) => {
    void import('@/features/billing/plans').then(({ plansQuery }) =>
      context.queryClient.prefetchQuery(plansQuery),
    )
  },
  component: () => (
    <AuthShell>
      <Outlet />
    </AuthShell>
  ),
})
