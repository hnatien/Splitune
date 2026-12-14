import { createFileRoute } from '@tanstack/react-router'
import { Help } from '@/features/marketing/help'
import { m } from '@/lib/i18n'

// Help (27 §3.2).
export const Route = createFileRoute('/_marketing/help')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.help']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Help signedIn={Boolean(me)} />
}
