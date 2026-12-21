import { Instrument } from '@splitune/contracts'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { FixPage } from '@/features/practice/fix-page'
import { PracticeError, PracticeLoading } from '@/features/practice/practice-loading'
import { m } from '@/lib/i18n'
import { requireAudioEngine } from '@/lib/require-audio'
import { requireSignIn } from '@/lib/require-sign-in'

// Fix (27 §3.8, 12 §4): a page of its own for working through every unsure note and chord of one
// part, with the way back to the song as Practice was left. Client-only like Practice (10 §1).
// The search names the part and where to start: a bar (1-based, as ?loop=), a note or a chord in
// it, or the next / previous unsure spot (J / K pressed on Practice). Its code is this route's
// own, outside the practice route's JS budget (12 §10).
const Search = z.object({
  part: Instrument.optional().catch(undefined),
  bar: z.coerce.number().int().min(0).optional().catch(undefined),
  end: z.coerce.number().int().min(0).optional().catch(undefined),
  note: z.string().max(80).optional().catch(undefined),
  chord: z.string().max(80).optional().catch(undefined),
  step: z.enum(['next', 'previous']).optional().catch(undefined),
})

export const Route = createFileRoute('/_focus/songs/$songId/edit')({
  ssr: false,
  validateSearch: Search,
  // As Practice: a visitor may fix their example song on the device (13 §1); every other song
  // needs an account.
  beforeLoad: async ({ context, location, params }) => {
    let guest = false
    if (!context.me) {
      const { enterAsGuest } = await import('@/features/onboarding/guest-entry')
      guest = await enterAsGuest(context.queryClient, params.songId)
      if (!guest) requireSignIn(context.me, location.href)
    }
    requireAudioEngine()
    return { guest }
  },
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['fix.page_title']() }) }] }),
  pendingComponent: PracticeLoading,
  errorComponent: FixRouteError,
  component: Fix,
})

function FixRouteError({ reset }: { reset: () => void }) {
  const router = useRouter()
  return (
    <PracticeError
      title={m['practice.load_failed']()}
      description={m['practice.load_failed_hint']()}
      onRetry={() => {
        reset()
        void router.invalidate()
      }}
      retryLabel={m['common.try_again']()}
      backLabel={m['practice.back_to_library']()}
    />
  )
}

function Fix() {
  const { songId } = Route.useParams()
  const search = Route.useSearch()
  const { guest } = Route.useRouteContext()
  return <FixPage songId={songId} search={search} guest={guest} />
}
