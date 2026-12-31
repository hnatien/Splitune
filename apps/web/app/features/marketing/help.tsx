import { Link } from '@tanstack/react-router'
import { ArrowDownIcon, SearchIcon } from 'lucide-react'
import { type FormEvent, type MouseEvent, useEffect, useId, useState } from 'react'
import { CONTACT_EMAIL } from '@/lib/contact'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Input } from '@/ui/input'
import { LINK, type Topic, topics } from './help/answers'
import { KEYS } from './help/keys'
import { search } from './help/search'
import { Rail } from './rail'
import { Questions, Section, SITE, WayIn } from './site'

// Help (27 §3.2): search or a topic first, then every answer on the one page, the keys and the pedal,
// and the way in. The lead is out at the top and in at the foot. Everything here is still.

function Picture({
  of,
  height,
  sizes,
  lazy = true,
  className,
}: {
  of: 'unplugged' | 'plugged' | 'pedal'
  height: number
  sizes: string
  lazy?: boolean
  className?: string
}) {
  const file = (width: number) => `/art/help/${of}-${width}.webp`
  return (
    <img
      alt=""
      src={file(800)}
      srcSet={[480, 800, 1200].map((width) => `${file(width)} ${width}w`).join(', ')}
      sizes={sizes}
      width={1200}
      height={height}
      loading={lazy ? 'lazy' : 'eager'}
      // The opening one is what a phone paints last, and would wait behind every script (10 §9).
      fetchPriority={lazy ? undefined : 'high'}
      decoding="async"
      className={cn('block w-full object-cover', className)}
    />
  )
}

/** Opens an answer and puts the keyboard on its question. */
function reveal(id: string) {
  const answer = document.getElementById(id)?.querySelector('details')
  if (!answer) return
  answer.open = true
  answer.querySelector('summary')?.focus({ preventScroll: true })
}

/** Goes to an answer by its address, so that Back returns and the link can be sent to someone. */
function goTo(id: string) {
  if (window.location.hash === `#${id}`) {
    document.getElementById(id)?.scrollIntoView()
    reveal(id)
  } else window.location.hash = id
}

export function Help({
  signedIn,
  contact = CONTACT_EMAIL,
}: {
  signedIn: boolean
  /** Where a visitor writes to; without an address nothing offers it. */
  contact?: string | null
}) {
  const all = topics(signedIn)
  // An address that names an answer opens it, on arrival and whenever it changes.
  useEffect(() => {
    const follow = () => reveal(decodeURIComponent(window.location.hash.slice(1)))
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  return (
    <>
      <section
        aria-labelledby="help-title"
        className={cn(
          SITE,
          'grid gap-x-16 gap-y-12 pt-12 pb-20 sm:pt-20 sm:pb-28 lg:grid-cols-[7fr_5fr] lg:pt-12',
        )}
      >
        <div className="lg:pt-8">
          <h1 id="help-title" className="max-w-[9ch] text-show text-balance">
            {m['help.title']()}
          </h1>
          <p className="mt-6 max-w-[42ch] text-deck text-pretty text-muted-foreground">
            {m['help.body']()}
          </p>
          <Find topics={all} />
        </div>
        <div className="grid items-center overflow-hidden rounded-tile bg-plate-sand">
          <Picture
            of="unplugged"
            lazy={false}
            height={1400}
            sizes="(min-width: 1440px) 540px, (min-width: 1024px) 38vw, (min-width: 640px) 60vw, calc(100vw - 2.5rem)"
            className="aspect-square sm:max-lg:mx-auto sm:max-lg:w-3/5 sm:max-lg:mask-x-from-88% lg:max-xl:aspect-6/7 lg:max-xl:mask-b-from-90% xl:aspect-auto xl:h-full"
          />
        </div>
      </section>

      <Section labelledBy="help-answers" ground="panel" className="grid gap-x-16 lg:grid-cols-12">
        <h2 id="help-answers" className="sr-only">
          {m['help.questions_title']()}
        </h2>
        <div className="max-lg:hidden lg:col-span-3">
          <Rail label={m['legal.toc']()} sections={all} />
        </div>
        <div className="flex min-w-0 flex-col gap-20 lg:col-span-8 lg:col-start-5 lg:gap-28">
          {all.map(({ id, title, answers }) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-10">
              <h3 id={`${id}-title`} className="mb-6 text-chapter text-balance sm:mb-8">
                {title}
              </h3>
              <Questions items={answers} />
            </section>
          ))}
          {contact && (
            <div>
              <h3 className="text-chapter">{m['help.contact_title']()}</h3>
              <p className="mt-4 max-w-[50ch] text-lead text-pretty text-muted-foreground">
                {m['help.contact_body']()}
              </p>
              <a
                href={`mailto:${contact}`}
                className="mt-2 inline-flex min-h-target items-center rounded-media text-heading break-all underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
              >
                {contact}
              </a>
            </div>
          )}
        </div>
      </Section>

      <Hands signedIn={signedIn} />

      <Section labelledBy="help-close">
        <div className="grid items-center overflow-hidden rounded-tile bg-plate-sand lg:grid-cols-2">
          <div className="flex flex-col items-start p-6 pt-10 sm:p-12 lg:p-20">
            <h2 id="help-close" className="text-show text-balance">
              {m['help.close_title']()}
            </h2>
            <p className="mt-5 max-w-[30ch] text-deck text-pretty">
              {signedIn ? m['help.close_body_in']() : m['help.close_body']()}
            </p>
            <WayIn signedIn={signedIn} className="mt-8 max-sm:w-full" />
          </div>
          <Picture
            of="plugged"
            height={900}
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="aspect-4/3 max-lg:mask-t-from-88% lg:mask-l-from-92%"
          />
        </div>
      </Section>
    </>
  )
}

/** How many answers the list under the field holds: as many as there are topics, so nothing moves. */
const SHOWN = 6

/** The field and, under it, the topics; while something is typed, the answers that have it. */
function Find({ topics: all }: { topics: Topic[] }) {
  const [query, setQuery] = useState('')
  const status = useId()
  const items = all.flatMap(({ title, answers }) =>
    answers.map((answer) => ({ ...answer, topic: title })),
  )
  const asked = query.trim() !== ''
  const found = search(items, query)
  const shown = found.slice(0, SHOWN)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (found[0]) goTo(found[0].id)
  }
  const follow = (event: MouseEvent, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    goTo(id)
  }
  const rows =
    shown.length > 0
      ? shown.map(({ id, q, topic }) => ({ id, name: q, hint: topic }))
      : [...all, { id: 'keys', title: m['help.keys'](), hint: m['help.keys_hint']() }].map(
          ({ id, title, hint }) => ({ id, name: title, hint }),
        )
  return (
    <div className="mt-8 lg:max-w-2xl">
      {/* biome-ignore lint/a11y/useSemanticElements: <search> is newer than the Safari 16.4 floor (24 §2) */}
      <form role="search" onSubmit={submit} className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          name="q"
          autoComplete="off"
          enterKeyHint="go"
          aria-label={m['help.search']()}
          aria-describedby={status}
          placeholder={m['help.search_hint']()}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
          className="min-h-14 rounded-panel pl-13 text-lead pointer-coarse:text-lead [&::-webkit-search-cancel-button]:grayscale"
        />
      </form>
      <p id={status} role="status" className={'min-h-8 pt-2 text-body text-muted-foreground'}>
        {!asked
          ? ''
          : found.length === 0
            ? m['help.found_none']({ query: query.trim() })
            : found.length === 1
              ? m['help.found_one']()
              : m['help.found']({ count: String(found.length) })}
      </p>
      <nav aria-label={shown.length > 0 ? m['help.search']() : m['help.topics']()}>
        <ul className={'min-h-80 border-t border-border-strong'}>
          {rows.map(({ id, name, hint }) => (
            <li key={id} className="border-b border-border">
              <a
                href={`#${id}`}
                onClick={(event) => shown.length > 0 && follow(event, id)}
                className="group -mx-2 flex min-h-13 items-center gap-4 rounded-media px-2 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 flex-1 text-title text-pretty underline-offset-4 group-hover:underline">
                  {name}
                </span>
                <span className="text-right text-body text-muted-foreground max-sm:hidden">
                  {hint}
                </span>
                <ArrowDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

/** What a foot and a key do (27 §3.7.6), on black in both themes: the pedal, its two sides, the keys. */
function Hands({ signedIn }: { signedIn: boolean }) {
  const moments = [
    {
      when: m['help.pedal_playing'](),
      left: m['help.pedal_playing_left'](),
      right: m['help.pedal_playing_right'](),
    },
    {
      when: m['help.pedal_pass'](),
      left: m['practice.not_yet'](),
      right: m['practice.felt_clean'](),
    },
    {
      when: m['help.pedal_fix'](),
      left: m['help.pedal_fix_left'](),
      right: m['help.pedal_fix_right'](),
    },
  ]
  const sides = [
    { name: m['help.pedal_left'](), means: m['help.pedal_left_means']() },
    { name: m['help.pedal_right'](), means: m['help.pedal_right_means']() },
  ]
  return (
    <section
      id="keys"
      aria-labelledby="help-keys"
      data-appearance="dark"
      className="bg-stage py-20 text-foreground sm:py-28 lg:py-36"
    >
      <div className={SITE}>
        <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-[7fr_5fr]">
          <h2 id="help-keys" className="max-w-[14ch] text-show text-balance">
            {m['help.keys_title']()}
          </h2>
          <div className="max-w-[44ch] text-lead text-pretty text-muted-foreground">
            <p>{m['help.keys_body']()}</p>
            {signedIn && (
              <Link to="/settings/keyboard" className={LINK}>
                {m['help.open_settings']()}
              </Link>
            )}
          </div>
        </div>
        <div className="mt-12 grid items-center gap-x-16 gap-y-10 sm:mt-16 lg:grid-cols-2">
          <div className="overflow-hidden rounded-tile bg-plate-sand">
            <Picture
              of="pedal"
              height={900}
              sizes="(min-width: 1440px) 640px, (min-width: 1024px) 46vw, 100vw"
              className="aspect-4/3"
            />
          </div>
          <table className="w-full table-fixed text-left">
            <thead>
              <tr className="border-b border-border-strong align-bottom">
                <th scope="col" className="w-[30%] pr-4 pb-4 text-label font-medium">
                  <span className="sr-only">{m['help.pedal_when']()}</span>
                </th>
                {sides.map(({ name, means }) => (
                  <th key={name} scope="col" className="pr-4 pb-4 font-normal">
                    <span className="block text-label text-muted-foreground">{name}</span>
                    <span className="mt-1 block text-chapter">{means}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {moments.map(({ when, left, right }) => (
                <tr key={when} className="border-b border-border align-top">
                  <th
                    scope="row"
                    className="py-5 pr-4 text-body font-normal text-pretty text-muted-foreground"
                  >
                    {when}
                  </th>
                  <td className="py-5 pr-4 text-lead text-pretty">{left}</td>
                  <td className="py-5 text-lead text-pretty">{right}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="mt-20 text-heading sm:mt-28">{m['help.keys_list']()}</h3>
        <dl className="mt-6 grid grid-cols-2 gap-x-5 border-t border-border-strong sm:gap-x-16 lg:grid-cols-3">
          {KEYS.map(({ caps, does }) => (
            <div
              key={does()}
              className="flex justify-between gap-x-4 gap-y-3 border-b border-border py-4 max-sm:flex-col sm:min-h-20 sm:items-center"
            >
              <dt className="flex flex-wrap gap-1 sm:shrink-0 sm:gap-1.5">
                {caps().map((cap) => (
                  <kbd
                    key={cap}
                    className="grid h-10 min-w-8 place-items-center rounded-field border border-edge px-2 font-sans text-title sm:h-12 sm:min-w-12 sm:px-3"
                  >
                    {cap}
                  </kbd>
                ))}
              </dt>
              <dd className="text-body text-pretty sm:text-right">{does()}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
