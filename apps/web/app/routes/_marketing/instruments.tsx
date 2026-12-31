import { createFileRoute } from '@tanstack/react-router'
import { Instruments } from '@/features/marketing/instruments'
import { m } from '@/lib/i18n'

export const Route = createFileRoute('/_marketing/instruments')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.instruments']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Instruments signedIn={Boolean(me)} />
}
