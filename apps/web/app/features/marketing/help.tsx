import { Link } from '@tanstack/react-router'
import { type Capabilities, missingRequirements, probeCapabilities } from '@/lib/capabilities'
import { CONTACT_EMAIL } from '@/lib/contact'
import { m } from '@/lib/i18n'
import { useHydrated } from '@/lib/use-hydrated'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { Status } from '@/ui/status'
import { REQUIREMENT_LIST, REQUIREMENT_NAMES } from '../system/unsupported'
import {
  ARROW_LINK,
  GRID,
  JOINED,
  LinkArrow,
  type Question,
  Questions,
  Statement,
} from './page-kit'

// Help (27 §3.2): how the product behaves, asked before signing up. Built like Home: two-tone
// headings on the content edge, cells joined by hairlines, nothing that moves, only the close
// centred. It opens on the one question a visitor can't answer anywhere else until the practice
// screen turns them away, will it run here?, checked with the app's own probe
// (lib/capabilities.ts, the one that sends a browser to /unsupported) beside the versions it
// needs. Then the common questions in four topics, and the way to write to us when there is one.
// Every answer states what the code does today; what isn't built is said to be not built.

const SECTION = 'py-20 sm:py-28'

/** A section's heading on the leading edge. */
function Words({ id, claim, tail }: { id: string; claim: string; tail: string }) {
  return (
    <Statement id={id} size="section" stacked claim={claim} tail={tail} className="max-w-[30ch]" />
  )
}

/**
 * Whether this browser can run Splitune, said once the page is interactive (the server can't
 * know), beside the versions that can. Feature-detected, never read from the user agent (doc 24).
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
    <div className={cn(JOINED, 'lg:grid-cols-2')}>
      <div className="flex flex-col gap-4 p-6 sm:p-8">
        {/* Named for assistive tech when it arrives, after the page has hydrated. */}
        <p aria-live="polite" className="min-h-7">
          {hydrated &&
            (missing.length === 0 ? (
              <Status
                kind="ready"
                className="items-start text-title text-foreground *:last:whitespace-normal"
              >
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
        <p className="max-w-[48ch] text-body text-pretty text-muted-foreground">
          {m['help.check_body']()}
        </p>
      </div>
      <dl className="flex flex-col justify-center px-6 py-3 sm:px-8 sm:py-4">
        {browsers.map(({ name, version }) => (
          <div
            key={name}
            className="flex items-baseline justify-between gap-4 border-t border-border py-3.5 first:border-t-0"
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
        { q: m['help.q_install'](), a: m['help.a_install']() },
        { q: m['help.q_in_app'](), a: m['help.a_in_app']() },
      ],
    },
    {
      id: 'analysis',
      name: m['help.topic_analysis'](),
      questions: [
        { q: m['help.q_time'](), a: m['help.a_time']() },
        { q: m['help.q_queue'](), a: m['help.a_queue']() },
        { q: m['pricing.faq_failed_q'](), a: m['pricing.faq_failed_a']() },
      ],
    },
    {
      id: 'practice',
      name: m['help.topic_practice'](),
      questions: [
        {
          q: m['help.q_pedals'](),
          a: m['help.a_pedals'](),
          more: <p>{m['help.a_pedal_does']()}</p>,
        },
        { q: m['help.q_keys'](), a: m['help.a_keys']() },
        {
          q: m['help.q_offline'](),
          a: m['help.a_offline'](),
          more: <p>{m['help.a_offline_later']()}</p>,
        },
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
            <p className="flex flex-wrap gap-x-5">
              <Link
                to="/legal/$page"
                params={{ page: 'terms' }}
                hash="your-songs"
                className={ARROW_LINK}
              >
                {m['how.songs_terms']()}
                <LinkArrow />
              </Link>
              <Link to="/legal/$page" params={{ page: 'privacy' }} className={ARROW_LINK}>
                {m['legal.privacy_title']()}
                <LinkArrow />
              </Link>
            </p>
          ),
        },
        { q: m['help.q_data'](), a: m['help.a_data']() },
        {
          q: m['help.q_export'](),
          a: m['help.a_export'](),
          more: (
            <Link to="/pricing" className={cn(ARROW_LINK, 'w-fit')}>
              {m['home.pricing_link']()}
              <LinkArrow />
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
  /** The address to write to; without one the close offers the example song alone. */
  contact?: string | null
  /** The capability probe; a story passes one that finds something missing. */
  probe?: () => Capabilities
}) {
  return (
    <div className="stage-ground bg-background">
      <header className={cn(GRID, 'pt-14 pb-4 sm:pt-20')}>
        <Statement
          as="h1"
          stacked
          claim={`${m['nav.help']()}.`}
          tail={m['help.intro']()}
          className="max-w-[22ch]"
        />
      </header>

      <section aria-labelledby="browser-check" className={SECTION}>
        <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
          <Words id="browser-check" claim={m['help.check_title']()} tail={m['help.check_tail']()} />
          <BrowserCheck probe={probe} />
        </div>
      </section>

      <section aria-labelledby="questions-title" className={SECTION}>
        <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
          <Words
            id="questions-title"
            claim={m['help.questions_title']()}
            tail={m['help.questions_tail']()}
          />
          <div className="flex flex-col gap-12 sm:gap-16">
            {topics().map((topic) => (
              <section
                key={topic.id}
                id={topic.id}
                aria-labelledby={`${topic.id}-title`}
                className="grid scroll-mt-24 gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
              >
                <h3 id={`${topic.id}-title`} className="text-heading lg:pt-6">
                  {topic.name}
                </h3>
                <Questions items={topic.questions} />
              </section>
            ))}
          </div>
        </div>
      </section>

      <section
        id={contact ? 'contact' : undefined}
        aria-labelledby="contact-title"
        className="mt-8 border-t border-border py-32 sm:py-44"
      >
        <div className={cn(GRID, 'flex flex-col items-center gap-6 text-center')}>
          <Statement
            id="contact-title"
            size="headline"
            claim={contact ? m['help.contact_title']() : m['help.close_title']()}
            className="max-w-[16ch]"
          />
          <p className="max-w-[40ch] text-lead text-pretty text-muted-foreground">
            {contact ? m['help.contact_body']() : m['help.close_body']()}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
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
              <a
                href={`mailto:${contact}`}
                className={buttonVariants({ variant: 'outline', size: 'lg' })}
              >
                {m['help.contact_link']({ address: contact })}
              </a>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
