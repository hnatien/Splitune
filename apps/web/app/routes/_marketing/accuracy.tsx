import { createFileRoute } from '@tanstack/react-router'
import { Accuracy } from '@/features/marketing/accuracy'
import { m } from '@/lib/i18n'

export const Route = createFileRoute('/_marketing/accuracy')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.accuracy']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Accuracy signedIn={Boolean(me)} />
}
