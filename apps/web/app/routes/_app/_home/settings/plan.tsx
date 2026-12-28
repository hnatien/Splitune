import { createFileRoute } from '@tanstack/react-router'
import { toAccount } from '@/features/settings/account-redirect'

// Plan is Billing now (27 §1 route map); old links and checkout returns keep `?checkout=`.
export const Route = createFileRoute('/_app/_home/settings/plan')({
  beforeLoad: ({ search }) => toAccount('billing', search),
})
