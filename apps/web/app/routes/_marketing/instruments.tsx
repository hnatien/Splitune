import { createFileRoute } from '@tanstack/react-router'
import { Placeholder } from '@/features/marketing/placeholder'
import { m } from '@/lib/i18n'

// A placeholder until the page is written (27 §3.2).
export const Route = createFileRoute('/_marketing/instruments')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.instruments']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return (
    <Placeholder
      title={m['nav.instruments']()}
      body={m['site.instruments_body']()}
      plate="lime"
      signedIn={Boolean(me)}
    />
  )
}
