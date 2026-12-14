import { createFileRoute } from '@tanstack/react-router'
import { Instruments } from '@/features/marketing/instruments'
import { m } from '@/lib/i18n'

// Instruments and songs (27 §3.2).
export const Route = createFileRoute('/_marketing/instruments')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['instruments.title']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Instruments signedIn={Boolean(me)} />
}
