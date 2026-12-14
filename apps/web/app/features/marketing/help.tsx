import { Link } from '@tanstack/react-router'
import { ChevronRightIcon } from 'lucide-react'
import { type Capabilities, missingRequirements, probeCapabilities } from '@/lib/capabilities'
import { CONTACT_EMAIL } from '@/lib/contact'
import { m } from '@/lib/i18n'
import { useHydrated } from '@/lib/use-hydrated'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { Status } from '@/ui/status'
import { REQUIREMENT_LIST, REQUIREMENT_NAMES } from '../system/unsupported'
import {
  CHAPTER,
  GRID,
  MORE,
  NoteMark,
  Notes,
  type Question,
  Questions,
  SectionRow,
  Statement,
  TILE,
} from './page-kit'
import { Reveal } from './reveal'
import { useCurrentSection } from './use-current-section'

// Help (27 §3.2): how the product behaves, asked before signing up. It opens on the question a
// visitor can't answer anywhere else until the practice screen turns them away: will it run here?
// One tile checks this browser with the app's own probe (lib/capabilities.ts, the one that sends
// a browser to /unsupported) and lists the versions it needs. Then the questions by topic, the
// topic's name on the leading side and its questions beside it as the same list Pricing uses, with
// the topics as a row held under the bar. It closes on the way to write to us, when there is one.
// Every answer states what the code does today; what isn't built is said to be not built.

/**
 * Whether this browser can run Splitune, said once the page is interactive (the server can't
 * know), and the versions that can. Feature-detected, never read from the user agent (doc 24).
 */
function BrowserCheck({ probe }: { probe: () => Capabilities }) {
  const hydrated = useHydrated()
  const missing = hydrated ? missingRequirements(probe()) : []
  const browsers = [
    { name: m['help.browser_chromium'](), version: '111' },
    { name: m['help.browser_safari'](), version: '16.4' },
    { name: m['help.browser_firefox'](), version: '128' },
    { name: m['help.browser_samsung'](), version: '23' },
  ]
  return (
    <div className={cn(TILE, 'mx-auto grid w-full max-w-240 bg-panel lg:grid-cols-2')}>
      <div className="flex flex-col gap-4 p-7 sm:p-10">
        <h2 id="browser-check" className="text-tile text-balance">
          {m['help.check_title']()}
        </h2>
        {/* Named for assistive tech when it arrives, after the page has hydrated. */}
        <p aria-live="polite" className="min-h-6">
          {hydrated &&
            (missing.length === 0 ? (
              <Status kind="ready" className="text-title text-foreground">
                {m['help.check_ok']()}
              </Status>
            ) : (
              <Status
                kind="attention"
                className="items-start text-title text-foreground *:last:whitespace-normal"
              >
                {m['help.check_missing']({
                  missing: REQUIREMENT_LIST.format(
                    missing.map((requirement) => REQUIREMENT_NAMES[requirement]()),
                  ),
                })}
              </Status>
            ))}
        </p>
        <p className="max-w-[44ch] text-lead text-pretty text-muted-foreground">
          {m['help.check_body']()}
        </p>
      </div>
      <dl className="flex flex-col justify-center px-7 pb-7 sm:px-10 sm:pb-10 lg:py-10">
        {browsers.map(({ name, version }) => (
          <div
            key={name}
            className="flex items-baseline justify-between gap-4 border-t border-border py-3.5 last:border-b"
          >
            <dt className="text-body text-pretty">{name}</dt>
            <dd className="shrink-0 text-body text-muted-foreground tabular-nums">
              {m['help.browser_version']({ version })}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

type Topic = { id: string; name: string; questions: Question[] }

function topics(): Topic[] {
  return [
    {
      id: 'devices',
      name: m['help.topic_devices'](),
      questions: [
        { q: m['help.q_phone'](), a: m['help.a_phone']() },
        { q: m['help.q_unsupported'](), a: m['help.a_unsupported']() },
        { q: m['help.q_install'](), a: m['help.a_install']() },
        { q: m['help.q_in_app'](), a: m['help.a_in_app']() },
      ],
    },
    {
      id: 'analysis',
      name: m['help.topic_analysis'](),
      questions: [
        {
          q: m['help.q_time'](),
          a: m['help.a_time'](),
          more: (
            <p>
              {m['help.a_time_measured']()}
              <NoteMark n={1} />
            </p>
          ),
        },
        { q: m['help.q_queue'](), a: m['help.a_queue']() },
        { q: m['pricing.faq_failed_q'](), a: m['pricing.faq_failed_a']() },
      ],
    },
    {
      id: 'offline',
      name: m['help.topic_offline'](),
      questions: [
        { q: m['help.q_offline'](), a: m['help.a_offline']() },
        { q: m['help.q_offline_later'](), a: m['help.a_offline_later']() },
      ],
    },
    {
      id: 'pedals',
      name: m['help.topic_pedals'](),
      questions: [
        { q: m['help.q_pedals'](), a: m['help.a_pedals']() },
        { q: m['help.q_pedal_does'](), a: m['help.a_pedal_does']() },
        { q: m['help.q_keys'](), a: m['help.a_keys']() },
      ],
    },
    {
      id: 'export',
      name: m['help.topic_export'](),
      questions: [
        {
          q: m['help.q_export'](),
          a: m['help.a_export'](),
          more: (
            <Link to="/pricing" className={cn(MORE, 'w-fit text-foreground')}>
              {m['home.pricing_link']()}
              <ChevronRightIcon aria-hidden className="size-4" />
            </Link>
          ),
        },
        { q: m['help.q_data'](), a: m['help.a_data']() },
      ],
    },
    {
      id: 'songs',
      name: m['help.topic_songs'](),
      questions: [
        { q: m['help.q_account'](), a: m['help.a_account']() },
        {
          q: m['help.q_songs'](),
          a: m['help.a_songs'](),
          more: (
            <p className="flex flex-wrap gap-x-5 gap-y-1">
              <Link
                to="/legal/$page"
                params={{ page: 'terms' }}
                hash="your-songs"
                className={cn(MORE, 'text-foreground')}
              >
                {m['how.songs_terms']()}
                <ChevronRightIcon aria-hidden className="size-4" />
              </Link>
              <Link
                to="/legal/$page"
                params={{ page: 'privacy' }}
                className={cn(MORE, 'text-foreground')}
              >
                {m['legal.privacy_title']()}
                <ChevronRightIcon aria-hidden className="size-4" />
              </Link>
            </p>
          ),
        },
        {
          q: m['help.q_instrument'](),
          a: m['help.a_instrument'](),
          more: (
            <Link to="/instruments" className={cn(MORE, 'w-fit text-foreground')}>
              {m['instruments.title']()}
              <ChevronRightIcon aria-hidden className="size-4" />
            </Link>
          ),
        },
      ],
    },
  ]
}

export function Help({
  signedIn = false,
  contact = CONTACT_EMAIL,
  probe = probeCapabilities,
}: {
  signedIn?: boolean
  /** The address to write to; without one the contact section is left out. */
  contact?: string | null
  /** The capability probe; a story passes one that finds something missing. */
  probe?: () => Capabilities
}) {
  const all = topics()
  const sections = [
    ...all.map(({ id, name }) => ({ id, name })),
    ...(contact ? [{ id: 'contact', name: m['footer.contact']() }] : []),
  ]
  const current = useCurrentSection(sections.map((section) => section.id))
  return (
    <div className="stage-ground bg-background">
      <header className={cn(GRID, 'pt-16 pb-10 text-center sm:pt-28 sm:pb-14')}>
        <Statement
          as="h1"
          size="headline"
          stacked
          claim={`${m['nav.help']()}.`}
          tail={m['help.intro']()}
        />
      </header>

      <SectionRow label={m['help.nav']()} sections={sections} current={current} />

      <section aria-labelledby="browser-check" className="py-16 sm:py-24">
        <div className={GRID}>
          <BrowserCheck probe={probe} />
        </div>
      </section>

      <div className="bg-panel">
        <div className={cn(GRID, 'flex flex-col py-8 sm:py-12')}>
          {all.map((topic) => (
            <section
              key={topic.id}
              id={topic.id}
              aria-labelledby={`${topic.id}-title`}
              className="grid gap-x-10 gap-y-6 py-12 sm:py-16 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
            >
              <Reveal>
                <h2 id={`${topic.id}-title`} className="text-tile text-balance lg:sticky lg:top-36">
                  {topic.name}
                </h2>
              </Reveal>
              <Reveal order={1}>
                <Questions items={topic.questions} />
              </Reveal>
            </section>
          ))}
        </div>
      </div>

      <section
        id={contact ? 'contact' : undefined}
        aria-labelledby="contact-title"
        className={CHAPTER}
      >
        <Reveal className={cn(GRID, 'flex flex-col items-center gap-5 text-center')}>
          <Statement
            id="contact-title"
            claim={contact ? m['help.contact_title']() : m['help.close_title']()}
            className="max-w-[16ch]"
          />
          <p className="max-w-[40ch] text-intro text-pretty text-muted-foreground">
            {contact ? m['help.contact_body']() : m['help.close_body']()}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2">
            {signedIn ? (
              <Link to="/library" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_library']()}
              </Link>
            ) : (
              <Link to="/start" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_example']()}
              </Link>
            )}
            {contact && (
              <a href={`mailto:${contact}`} className={MORE}>
                {m['help.contact_link']({ address: contact })}
                <ChevronRightIcon aria-hidden className="size-4" />
              </a>
            )}
          </div>
        </Reveal>
      </section>

      <Notes items={[m['help.note_time']()]} />
    </div>
  )
}
