import { createFileRoute } from '@tanstack/react-router'
import { Placeholder } from '@/features/marketing/placeholder'
import { m } from '@/lib/i18n'

// A placeholder until the page is written (27 §3.2).
export const Route = createFileRoute('/_marketing/pricing')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.pricing']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return (
    <Placeholder
      title={m['nav.pricing']()}
      body={m['site.pricing_body']()}
      plate="pink"
      signedIn={Boolean(me)}
    />
  )
}
