import { Link } from '@tanstack/react-router'
import { type Capabilities, missingRequirements, probeCapabilities } from '@/lib/capabilities'
import { CONTACT_EMAIL } from '@/lib/contact'
import { m } from '@/lib/i18n'
import { useHydrated } from '@/lib/use-hydrated'
import { cn } from '@/lib/utils'
import { Status } from '@/ui/status'
import { REQUIREMENT_LIST, REQUIREMENT_NAMES } from '../system/unsupported'
import {
  ARROW_LINK,
  Band,
  CARD,
  Close,
  Head,
  LinkArrow,
  Page,
  type Question,
  Questions,
  Rail,
  SITE,
} from './page-kit'
import { Reveal } from './reveal'
import { useCurrentSection } from './use-current-section'

// Help (27 §3.2): how the product behaves, asked before signing up, in the bands of the public
// pages (27 §3.2). A page of answers, so everything but the close stands on the leading edge. It
// opens on "will it run here?", checked with the app's own probe (lib/capabilities.ts, the one
// that sends a browser to /unsupported), as the card under the title. Then the questions by
// topic, beside a rail that names the topic being read. Every answer states what the code does
// today; what isn't built is said to be not built.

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
    <section
      aria-labelledby="browser-check"
      className={cn(CARD, 'grid gap-x-16 gap-y-10 p-6 sm:p-8 lg:grid-cols-12 lg:p-12')}
    >
      <div className="flex flex-col gap-6 lg:col-span-6">
        <div className="flex flex-col gap-1.5">
          <h2 id="browser-check" className="text-scene text-balance">
            {m['help.check_title']()}
          </h2>
          <p className="text-body text-pretty text-muted-foreground">{m['help.check_tail']()}</p>
        </div>
        {/* Named for assistive tech when it arrives, after the page has hydrated. */}
        <p aria-live="polite" className="min-h-14 sm:min-h-7">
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
        {/* What is missing is named with what it does above, so the way on stands here instead. */}
        <p className="max-w-[48ch] text-body text-pretty text-muted-foreground">
          {missing.length === 0 ? m['help.check_body']() : m['help.check_next']()}
        </p>
      </div>
      <dl className="flex flex-col self-end border-t border-border-strong lg:col-span-6">
        {browsers.map(({ name, version }) => (
          <div
            key={name}
            className="flex items-baseline justify-between gap-4 border-b border-border py-4"
          >
            <dt className="text-body text-pretty">{name}</dt>
            <dd className="shrink-0 text-body text-muted-foreground tabular-nums">
              {m['help.browser_version']({ version })}
            </dd>
          </div>
        ))}
      </dl>
    </section>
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
  const all = topics()
  const current = useCurrentSection(all.map((topic) => topic.id))
  return (
    <Page>
      <section aria-labelledby="help-title" className="pt-14 pb-24 sm:pt-20 sm:pb-32 lg:pb-40">
        <div className={cn(SITE, 'grid items-end gap-x-16 gap-y-8 lg:grid-cols-12')}>
          {/* Neither the title nor the sentence animates in: one of them is the LCP. */}
          <h1 id="help-title" className="text-show text-balance lg:col-span-7">
            {`${m['nav.help']()}.`}
          </h1>
          <p className="max-w-[44ch] text-deck text-pretty text-muted-foreground lg:col-span-5 lg:pb-2">
            {m['help.intro']()}
          </p>
        </div>
        <div className={cn(SITE, 'arrive pt-14 sm:pt-20')}>
          <BrowserCheck probe={probe} />
        </div>
      </section>

      <Band labelledBy="questions-title" ground="alt" className="flex flex-col gap-12 sm:gap-16">
        <Head
          id="questions-title"
          align="start"
          title={m['help.questions_title']()}
          body={m['help.questions_tail']()}
        />
        <div className="grid gap-x-16 lg:grid-cols-12">
          <div className="max-lg:hidden lg:col-span-3">
            <Rail
              label={m['help.topics_nav']()}
              steps={all.map(({ id, name }) => ({ id, name }))}
              current={current}
              numbered={false}
            />
          </div>
          <Reveal
            order={1}
            className="flex min-w-0 flex-col gap-16 sm:gap-20 lg:col-span-8 lg:col-start-5"
          >
            {all.map((topic) => (
              <section
                key={topic.id}
                id={topic.id}
                aria-labelledby={`${topic.id}-title`}
                className="flex scroll-mt-10 flex-col gap-6"
              >
                <h3 id={`${topic.id}-title`} className="text-scene">
                  {topic.name}
                </h3>
                <Questions items={topic.questions} />
              </section>
            ))}
          </Reveal>
        </div>
      </Band>

      <Close
        id="help-close"
        title={m['help.close_title']()}
        body={signedIn ? m['help.close_body_signed_in']() : m['help.close_body']()}
        signedIn={signedIn}
        note={
          contact && (
            <span className="flex flex-col items-center gap-1">
              <span>
                {m['help.contact_title']()} {m['help.contact_body']()}
              </span>
              <a href={`mailto:${contact}`} className={ARROW_LINK}>
                {m['help.contact_link']({ address: contact })}
                <LinkArrow />
              </a>
            </span>
          )
        }
      />
    </Page>
  )
}
