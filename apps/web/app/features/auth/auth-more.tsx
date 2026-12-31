import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { m } from '@/lib/i18n'
import { useHydrated } from '@/lib/use-hydrated'
import { plansQuery } from '../billing/plans'
import { ARROW_LINK, Asked, Band, Head, LinkArrow, Page } from './auth-kit'
import { PlanChoice } from './plan-choice'

// What lies under the auth page's door (claude.ai/login): the plans, then the questions an
// account raises. Its own chunk, so the form never waits for it. Prices
// that fail to load leave the plans out; every card's action is `onChoose`, back to the form.
// The route asks for the prices without waiting, so the server renders before they arrive and the
// client may have them by hydration: the plans wait for hydration, or React rebuilds the page.
export default function AuthMore({ onChoose }: { onChoose: () => void }) {
  const plans = useQuery(plansQuery)
  const hydrated = useHydrated()
  return (
    <Page>
      {hydrated && plans.data && (
        <Band labelledBy="auth-plans" className="flex flex-col gap-12 sm:gap-16">
          <Head id="auth-plans" title={m['auth.plans_title']()} body={m['pricing.intro']()} />
          <PlanChoice plans={plans.data} onChoose={onChoose} />
        </Band>
      )}
      <Asked
        id="auth-questions"
        ground="alt"
        title={m['help.questions_title']()}
        items={[
          { q: m['help.q_account'](), a: m['help.a_account']() },
          { q: m['auth.faq_email_q'](), a: m['auth.faq_email_a']() },
          { q: m['auth.faq_reset_q'](), a: m['auth.faq_reset_a']() },
          { q: m['pricing.faq_demo_q'](), a: m['pricing.faq_demo_a']() },
        ]}
      >
        <Link to="/help" className={ARROW_LINK}>
          {m['instruments.close_help']()}
          <LinkArrow />
        </Link>
      </Asked>
    </Page>
  )
}
