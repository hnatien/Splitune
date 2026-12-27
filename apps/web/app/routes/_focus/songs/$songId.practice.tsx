import { ExampleId, Instrument, Level } from '@splitune/contracts'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { z } from 'zod'
import { PracticeError, PracticeLoading } from '@/features/practice/practice-loading'
import { PracticePage } from '@/features/practice/practice-page'
import { m } from '@/lib/i18n'
import { requireAudioEngine } from '@/lib/require-audio'
import { requireSignIn } from '@/lib/require-sign-in'

// Practice (12, 27 §3.7): client-only (10 §1), the progressive practice screen. Typed search params
// make setups bookmarkable (?view=tab|chords&loop=17-20&speed=70&mix=minus-one; bars 1-based), and
// ?tab= opens the Loop or Mix dialog, the Progress dialog or the Aa popover; ?tab=fix, an
// older link, opens the Fix page (27 §1, §3.8).
const Search = z.object({
  view: z.enum(['tab', 'chords']).optional().catch(undefined),
  loop: z
    .string()
    .regex(/^\d+-\d+$/)
    .optional()
    .catch(undefined),
  speed: z.coerce.number().int().min(25).max(200).optional().catch(undefined),
  mix: z.enum(['your-part', 'minus-one', 'original']).optional().catch(undefined),
  level: z
    .enum(['chords_only', 'simplified', 'as_transcribed', 'roots', 'full', 'core_groove'])
    .optional()
    .catch(undefined),
  tab: z.enum(['loop', 'mix', 'progress', 'display', 'fix']).optional().catch(undefined),
  // Seconds into the song: the place picked on the library's waveform (27 §3.5).
  at: z.coerce.number().min(0).optional().catch(undefined),
  // Opened from the library: ask which part to practise first (27 §3.7.8). Gone once answered.
  ask: z.literal('part').optional().catch(undefined),
  // An example song opened from "Try an example song" (27 §3.3): which one, and the answers it was
  // chosen for (what you play, how long you've played). The guide shows while they are here.
  example: ExampleId.optional().catch(undefined),
  instrument: Instrument.optional().catch(undefined),
  played: Level.optional().catch(undefined),
})

// The example flow only: the onboarding guide loads on demand, outside the route's JS budget
// (12 §10).
const OnboardingGuide = lazy(() =>
  import('@/features/onboarding/guide').then((module) => ({ default: module.OnboardingGuide })),
)

export const Route = createFileRoute('/_focus/songs/$songId/practice')({
  ssr: false,
  validateSearch: Search,
  // A signed-out visitor may practise an example song, kept on the device until they sign in
  // (13 §1); every other song needs an account.
  beforeLoad: async ({ context, location, params, search }) => {
    if (search.tab === 'fix') {
      throw redirect({
        to: '/songs/$songId/edit',
        params: { songId: params.songId },
        replace: true,
      })
    }
    let guest = false
    if (!context.me) {
      const { enterAsGuest } = await import('@/features/onboarding/guest-entry')
      guest = await enterAsGuest(context.queryClient, params.songId)
      if (!guest) requireSignIn(context.me, location.href)
    }
    requireAudioEngine()
    return { guest }
  },
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['practice.title']() }) }] }),
  pendingComponent: PracticeLoading,
  errorComponent: PracticeRouteError,
  component: Practice,
})

// A failure while the screen opens stays inside the focus shell with a way on: Try again, or
// back to the library (27 §5.4), instead of the app's root error page.
function PracticeRouteError({ reset }: { reset: () => void }) {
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

function Practice() {
  const { songId } = Route.useParams()
  const { example, instrument, played, ...search } = Route.useSearch()
  const { guest } = Route.useRouteContext()
  // Another example from the guide's Change sheet is a fresh practice screen on its own loop,
  // speed and level (27 §3.3), even when it is the same song for another instrument.
  const key = example && `${example}:${instrument}:${played}`
  return (
    <PracticePage key={key || undefined} songId={songId} search={search} guest={guest}>
      {example && (
        <Suspense fallback={null}>
          <OnboardingGuide
            exampleId={example}
            answers={{ instrument: instrument ?? null, level: played ?? null }}
          />
        </Suspense>
      )}
    </PracticePage>
  )
}
