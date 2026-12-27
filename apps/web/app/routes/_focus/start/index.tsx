import { Instrument } from '@splitune/contracts'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { StartPage } from '@/features/onboarding/start-page'
import { m } from '@/lib/i18n'

// /start (27 §3.3): the learner picks a song they know and it opens playing. Links may name the
// instrument (/start?instrument=bass from the instrument pages); earlier links with ?step=, ?song=
// or ?level= land here too and keep only that.
const Search = z.object({
  instrument: Instrument.optional().catch(undefined),
})

export const Route = createFileRoute('/_focus/start/')({
  validateSearch: Search,
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['start.title']() }) }] }),
  component: Start,
})

function Start() {
  const { me } = Route.useRouteContext()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <StartPage
      search={search}
      go={(next) => void navigate({ search: next, replace: true })}
      signedIn={Boolean(me)}
      profile={me ? { instrument: me.primary_instrument } : undefined}
    />
  )
}
