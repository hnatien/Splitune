import { useQuery } from '@tanstack/react-query'
import { m } from '@/lib/i18n'
import { plansQuery } from '../../billing/plans'
import { FairUse, PlanCards, PricesMissing } from '../plan-cards'
import { Section } from '../site'

// The plans on Home (27 §3.1): the same cards as Pricing, without its pictures.

export function Plans({ signedIn }: { signedIn: boolean }) {
  const plans = useQuery(plansQuery)
  return (
    <Section labelledBy="home-plans" ground="panel">
      <h2 id="home-plans" className="text-chapter text-balance">
        {m['home.plans_title']()}
      </h2>
      <p className="mt-5 max-w-[44ch] text-deck text-pretty text-muted-foreground">
        {m['home.plans_body']()}
      </p>
      {plans.data ? (
        <>
          <PlanCards
            plans={plans.data}
            signedIn={signedIn}
            className="mt-12 *:bg-background sm:mt-16"
          />
          <FairUse plans={plans.data} className="mt-8" />
        </>
      ) : (
        <PricesMissing className="mt-10" />
      )}
    </Section>
  )
}
