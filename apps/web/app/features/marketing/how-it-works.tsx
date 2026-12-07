import { Link } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { DemoClockProvider } from './demo-clock'
import { HowStage } from './how-scenes'
import { GRID, Statement } from './page-kit'
import { useCurrentSection } from './use-current-section'

// How it works (27 §3.2): the pipeline in plain language, with an honest note on accuracy. The
// title as a two-tone statement, then the four steps: on wide screens the step list stays beside
// them and the step being read carries the ink edge (with aria-current); on narrow ones the list
// is one row held under the bar, scrolling sideways. The steps are one ordered list, each its
// title and what happens, then a picture of the app at that step, following the example riff on
// the page's clock: a playhead crosses the upload, the stems and the tab together, and each
// picture has the pause beside it. Each picture is one image with a text alternative. The page's
// one primary is the example song at the end. Nothing is driven by scrolling.

const stepId = (index: number) => `how-step-${index + 1}`

export function HowItWorks({ signedIn = false }: { signedIn?: boolean }) {
  const steps = [
    {
      title: m['how.step_1_title'](),
      body: m['how.step_1_body'](),
      short: m['how.step_1_short'](),
    },
    {
      title: m['how.step_2_title'](),
      body: m['how.step_2_body'](),
      short: m['how.step_2_short'](),
    },
    {
      title: m['how.step_3_title'](),
      body: m['how.step_3_body'](),
      short: m['how.step_3_short'](),
    },
    {
      title: m['how.step_4_title'](),
      body: m['how.step_4_body'](),
      short: m['how.step_4_short'](),
    },
  ]
  const current = useCurrentSection(steps.map((_, i) => stepId(i)))
  // Where the row scrolls sideways (phones), the marked step is kept in it.
  const row = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = row.current
    const mark = list?.querySelector<HTMLElement>('[aria-current=step]')
    if (!list || !mark || current === undefined) return
    const start = mark.offsetLeft - list.offsetLeft
    if (start < list.scrollLeft || start + mark.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = start - (list.clientWidth - mark.offsetWidth) / 2
    }
  }, [current])
  return (
    <DemoClockProvider>
      <div className="flex flex-col pb-24">
        <header className={cn(GRID, 'pt-14 sm:pt-24')}>
          <Statement
            as="h1"
            size="headline"
            claim={`${m['how.title']()}.`}
            tail={m['how.intro']()}
            className="max-w-[20ch]"
          />
        </header>

        <div
          className={cn(
            GRID,
            'grid grid-cols-[minmax(0,1fr)] pt-12 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16 lg:pt-24',
          )}
        >
          {/* Under the bar (min-h-16); the steps' scroll margin and the page's scroll padding clear
            both, and keep a step reached by its link above the band that useCurrentSection reads,
            so the step before it is not the one marked. */}
          <nav
            aria-label={m['how.nav']()}
            className="sticky top-16 z-(--z-sticky) -mx-4 bg-background/85 px-4 py-2 backdrop-blur-md max-lg:border-b max-lg:border-border sm:-mx-6 sm:px-6 lg:top-28 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
          >
            <ol
              ref={row}
              className="-mx-1 flex gap-1 overflow-x-auto px-1 py-1 lg:flex-col lg:gap-0"
            >
              {steps.map((step, i) => {
                const here = current === stepId(i)
                return (
                  <li key={step.title} className="shrink-0">
                    <a
                      href={`#${stepId(i)}`}
                      aria-current={here ? 'step' : undefined}
                      className={cn(
                        buttonVariants({ variant: 'quiet' }),
                        'justify-start gap-3 aria-[current=step]:text-foreground aria-[current=step]:inset-ring-[1.5px] aria-[current=step]:inset-ring-selected lg:w-full lg:px-4',
                      )}
                    >
                      <span aria-hidden className="text-muted-foreground tabular-nums">
                        {i + 1}
                      </span>
                      {step.short}
                    </a>
                  </li>
                )
              })}
            </ol>
          </nav>

          <ol className="flex flex-col">
            {steps.map((step, i) => (
              <li
                key={step.title}
                id={stepId(i)}
                className="flex scroll-mt-16 flex-col gap-10 border-b border-border py-16 last:border-b-0 sm:py-24 lg:first:pt-0"
              >
                <div className="flex flex-col gap-4">
                  <h2 className="max-w-[20ch] text-statement text-balance">{step.title}</h2>
                  <p className="max-w-reading text-lead text-pretty text-muted-foreground">
                    {step.body}
                  </p>
                </div>
                <HowStage step={i} />
              </li>
            ))}
          </ol>
        </div>

        <section
          aria-labelledby="accuracy"
          className={cn(GRID, 'flex flex-col items-center gap-6 pt-20 text-center sm:pt-32')}
        >
          <Statement
            id="accuracy"
            size="headline"
            claim={m['how.accuracy_title']()}
            className="max-w-[14ch]"
          />
          <p className="max-w-[48ch] text-lead text-pretty text-muted-foreground">
            {m['how.accuracy_body']()}
          </p>
          <div className="pt-2">
            {signedIn ? (
              <Link to="/library" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_library']()}
              </Link>
            ) : (
              <Link to="/start" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_example']()}
              </Link>
            )}
          </div>
        </section>
      </div>
    </DemoClockProvider>
  )
}
