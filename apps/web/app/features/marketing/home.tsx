import { Link } from '@tanstack/react-router'
import { FileMusicIcon, LinkIcon, MicIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { Honest } from './home/honest'
import { Light } from './home/light'
import { Plans } from './home/plans'
import { Posters } from './home/posters'
import { Practice } from './home/practice'
import { SongFlow } from './home/song-flow'
import { Questions, Section, SITE, WayIn } from './site'

// Home (27 §3.1): what Splitune does, shown once in motion; then how you practise with it, how each
// instrument reads, where it is unsure, how your own song goes in, the plans and the questions.
// Only the hero's card moves; there is no sound, and nothing follows the scroll.

export function Home({ signedIn, flowAt }: { signedIn: boolean; flowAt?: number }) {
  return (
    <>
      <section aria-labelledby="home-title" className={cn(SITE, 'pt-10 sm:pt-14')}>
        <div className="flex flex-col items-start sm:items-center sm:text-center">
          <h1 id="home-title" className="text-show">
            {m['home.title_in']()} <br className="xl:hidden" />
            {m['home.title_out']()}
          </h1>
          <p className="mt-5 max-w-[46ch] text-deck text-pretty text-muted-foreground sm:text-balance">
            {m['home.subhead']()}
          </p>
          <WayIn signedIn={signedIn} className="mt-7 max-sm:w-full" />
          {!signedIn && (
            <p className="mt-3 text-body text-muted-foreground max-sm:self-center">
              {m['home.cta_note']()}
            </p>
          )}
        </div>
        <div className="mt-9 sm:mt-11">
          <SongFlow {...(flowAt === undefined ? {} : { at: flowAt })} />
        </div>
      </section>

      <Practice />

      <Section labelledBy="home-reads" ground="panel">
        <div className="mb-10 flex flex-col gap-x-16 gap-y-5 sm:mb-14 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="home-reads" className="max-w-[14ch] text-chapter text-balance">
            {m['home.reads_title']()}
          </h2>
          <p className="max-w-[36ch] text-deck text-pretty text-muted-foreground">
            {m['home.reads_body']()}
          </p>
        </div>
        <Posters />
      </Section>

      <Honest />

      <div className={cn(SITE, 'pb-20 sm:pb-28 lg:pb-36')}>
        <Bring signedIn={signedIn} />
      </div>

      <Plans signedIn={signedIn} />

      <Section
        labelledBy="home-questions"
        className="grid gap-x-16 gap-y-10 lg:grid-cols-[1fr_1.6fr]"
      >
        <h2 id="home-questions" className="text-chapter text-balance">
          {m['home.questions_title']()}
        </h2>
        <Questions
          items={[
            { q: m['home.q_read'](), a: m['home.a_read']() },
            { q: m['home.q_other'](), a: m['home.a_other']() },
            { q: m['home.q_account'](), a: m['home.a_account']() },
            { q: m['home.q_wait'](), a: m['home.a_wait']() },
            { q: m['home.q_phone'](), a: m['home.a_phone']() },
          ]}
        />
      </Section>

      <section
        aria-labelledby="home-close"
        data-appearance="dark"
        className="overflow-hidden bg-stage pt-24 text-foreground sm:pt-36"
      >
        <div className={cn(SITE, 'relative flex flex-col items-center gap-9 text-center')}>
          <h2 id="home-close" className="text-show text-balance">
            {m['home.close_title']()}
          </h2>
          <WayIn signedIn={signedIn} />
        </div>
        {/* The light starts level with the button and runs into the footer. */}
        <div className="-mt-6 sm:-mt-14 lg:-mt-20">
          <Light held={flowAt !== undefined} />
        </div>
      </section>
    </>
  )
}

function Bring({ signedIn }: { signedIn: boolean }) {
  const ways = [
    { icon: FileMusicIcon, name: m['home.bring_file'](), detail: m['home.bring_file_detail']() },
    { icon: LinkIcon, name: m['home.bring_link'](), detail: m['home.bring_link_detail']() },
    { icon: MicIcon, name: m['home.bring_mic'](), detail: m['home.bring_mic_detail']() },
  ]
  return (
    <section
      aria-labelledby="home-bring"
      className="grid items-center gap-x-16 gap-y-12 overflow-hidden rounded-tile bg-plate-sand px-6 py-12 sm:px-12 sm:py-16 lg:grid-cols-2 lg:px-20 lg:py-24"
    >
      <div>
        <h2 id="home-bring" className="text-chapter text-balance">
          {m['home.bring_title']()}
        </h2>
        <p className="mt-5 max-w-[36ch] text-deck text-pretty">{m['home.bring_body']()}</p>
        <Link
          to={signedIn ? '/library' : '/auth/sign-up'}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'lg' }),
            'mt-8 inset-ring-foreground hover:bg-background',
          )}
        >
          {signedIn ? m['home.cta_library']() : m['home.bring_cta']()}
        </Link>
      </div>
      <ul className="flex flex-col gap-3 sm:gap-4">
        {ways.map(({ icon: Icon, name, detail }, i) => (
          <li
            key={name}
            className={cn(
              'flex items-center gap-4 rounded-dialog bg-background p-4 shadow-(--elevation-popover) sm:p-5',
              i === 1 && 'lg:ml-10',
              i === 2 && 'lg:ml-20',
              i === 0 && 'lg:mr-20',
              i === 1 && 'lg:mr-10',
            )}
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-cover bg-hover">
              <Icon aria-hidden className="size-5.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-title">{name}</span>
              <span className="block text-body text-muted-foreground">{detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
