import { createFileRoute } from '@tanstack/react-router'
import { Benchmarks } from '@/features/marketing/benchmarks'
import { m } from '@/lib/i18n'

// Benchmarks: the measured accuracy of each part (27 §3.2).
export const Route = createFileRoute('/_marketing/benchmarks')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['benchmarks.title']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return <Benchmarks signedIn={Boolean(me)} />
}
