import { Link } from '@tanstack/react-router'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ARROW_LINK, LinkArrow, type Question, Questions, SITE, WayIn } from '../page-kit'
import { ASIDE } from './layout'

/** What a visitor asks before bringing a song (27 §3.1), answered as Help answers it. */
export function Asked() {
  const items: Question[] = [
    { q: m['help.q_account'](), a: m['help.a_account']() },
    { q: m['help.q_time'](), a: m['help.a_time']() },
    { q: m['help.q_songs'](), a: m['help.a_songs']() },
    { q: m['help.q_phone'](), a: m['help.a_phone']() },
  ]
  return (
    <section
      aria-labelledby="questions"
      className={cn(SITE, 'grid gap-x-16 gap-y-10 py-20 sm:py-28 lg:grid-cols-12 lg:py-32')}
    >
      <div className="flex flex-col items-start gap-5 lg:col-span-4">
        <h2 id="questions" className="text-chapter text-balance lg:max-w-[9ch]">
          {m['home.questions_title']()}
        </h2>
        <Link to="/help" className={ARROW_LINK}>
          {m['home.questions_link']()}
          <LinkArrow />
        </Link>
      </div>
      <Questions items={items} className="lg:col-span-8" />
    </section>
  )
}

/** The page ends as it began: the claim on the left, the way in on the right (27 §3.1). */
export function Close({ signedIn }: { signedIn: boolean }) {
  return (
    <section
      aria-labelledby="start"
      className={cn(
        SITE,
        'flex flex-col gap-x-16 gap-y-8 pt-20 pb-28 sm:pt-28 sm:pb-36 lg:flex-row lg:items-end lg:justify-between lg:pt-32 lg:pb-48',
      )}
    >
      <h2 id="start" className="shrink-0 text-show max-[22rem]:text-chapter">
        {m['home.close_1']()} <br />
        {m['home.close_2']()}
      </h2>
      <div className={cn('flex flex-col items-start gap-6 lg:pb-2', ASIDE)}>
        <p className="max-w-[40ch] text-deck text-pretty text-muted-foreground">
          {m['home.close_body']()}{' '}
          <Link
            to="/pricing"
            className="text-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-(--duration-fast) hover:decoration-foreground"
          >
            {m['home.pricing_link']()}
          </Link>
        </p>
        <WayIn signedIn={signedIn} />
      </div>
    </section>
  )
}
