import { createFileRoute } from '@tanstack/react-router'
import { Placeholder } from '@/features/marketing/placeholder'
import { m } from '@/lib/i18n'

// A placeholder until the page is written (27 §3.2).
export const Route = createFileRoute('/_marketing/how-it-works')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['nav.how_it_works']() }) }] }),
  component: Page,
})

function Page() {
  const { me } = Route.useRouteContext()
  return (
    <Placeholder
      title={m['nav.how_it_works']()}
      body={m['site.how_body']()}
      plate="teal"
      signedIn={Boolean(me)}
    />
  )
}
