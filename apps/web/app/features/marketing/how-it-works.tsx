import { CheckIcon, MinusIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { AddWindow, Desk, Recording, Split, Written } from './how/pictures'
import { Stack } from './how/stack'
import { Questions, Section, SITE, WayIn } from './site'

// How it works (27 §3.2): one song from the recording to the part. It opens on the song taken apart,
// goes through the four steps in order, says which songs come out well, and answers what is left.
// No accuracy figure stands here. The opening picture parts once; everything else is still.

/** A step's place in the order, its name and what happens in it. */
function StepHead({
  step,
  id,
  title,
  body,
  className,
}: {
  step: number
  id: string
  title: string
  body: string
  className?: string
}) {
  return (
    <div className={className}>
      <p className="text-title text-muted-foreground">{m['how.step']({ step: String(step) })}</p>
      <h2 id={id} className="mt-3 max-w-[16ch] text-chapter text-balance">
        {title}
      </h2>
      <p className="mt-5 max-w-[40ch] text-deck text-pretty text-muted-foreground">{body}</p>
    </div>
  )
}

export function HowItWorks({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <section
        aria-labelledby="how-title"
        className={cn(
          SITE,
          'grid gap-x-12 gap-y-14 pt-12 pb-20 sm:pt-16 sm:pb-28 lg:grid-cols-[5fr_7fr] lg:pb-32',
        )}
      >
        <div className="flex flex-col items-start lg:pt-24">
          <h1 id="how-title" className="text-show text-balance">
            {m['how.title']()}
          </h1>
          <p className="mt-6 max-w-[38ch] text-deck text-pretty text-muted-foreground">
            {m['how.lead']()}
          </p>
          <WayIn signedIn={signedIn} className="mt-9 max-sm:w-full" />
        </div>
        <Stack className="mx-auto max-w-3xl" />
      </section>

      <Section
        labelledBy="how-add"
        ground="panel"
        className="grid grid-cols-1 items-center gap-x-16 gap-y-12 lg:grid-cols-[5fr_7fr]"
      >
        <StepHead step={1} id="how-add" title={m['how.add_title']()} body={m['how.add_body']()} />
        <AddWindow />
      </Section>

      <section
        aria-labelledby="how-split"
        data-appearance="dark"
        className="overflow-hidden bg-stage py-20 text-foreground sm:py-28 lg:py-36"
      >
        <div className={SITE}>
          <StepHead
            step={2}
            id="how-split"
            title={m['how.split_title']()}
            body={m['how.split_body']()}
            className="sm:mx-auto sm:flex sm:flex-col sm:items-center sm:text-center"
          />
        </div>
        <div className="mt-14 sm:mt-20">
          <Split />
        </div>
        <div className={cn(SITE, 'mt-16 sm:mt-24')}>
          <Cells
            items={[
              { title: m['how.found_beat'](), body: m['how.found_beat_body']() },
              { title: m['how.found_chords'](), body: m['how.found_chords_body']() },
              { title: m['how.found_wait'](), body: m['how.found_wait_body']() },
            ]}
          />
        </div>
      </section>

      <Section labelledBy="how-write">
        <div className="mb-10 grid items-end gap-x-16 gap-y-5 sm:mb-14 lg:grid-cols-2">
          <StepHead
            step={3}
            id="how-write"
            title={m['how.write_title']()}
            body={m['how.write_body']()}
          />
          <p className="max-w-[44ch] text-lead text-pretty text-muted-foreground lg:justify-self-end">
            {m['how.write_unsure']()}
          </p>
        </div>
        <Written />
      </Section>

      <Section
        labelledBy="how-practise"
        ground="panel"
        className="grid grid-cols-1 items-center gap-x-16 gap-y-12 lg:grid-cols-[7fr_5fr] xl:grid-cols-[8fr_5fr]"
      >
        <div className="max-lg:order-last">
          <Desk />
        </div>
        <div>
          <StepHead
            step={4}
            id="how-practise"
            title={m['how.practise_title']()}
            body={m['how.practise_body']()}
          />
          <ul className="mt-8 border-b border-border">
            {[m['how.practise_slow'](), m['how.practise_mute'](), m['how.practise_pass']()].map(
              (line) => (
                <li key={line} className="border-t border-border py-4 text-lead text-pretty">
                  {line}
                </li>
              ),
            )}
          </ul>
        </div>
      </Section>

      <Section labelledBy="how-songs">
        <h2 id="how-songs" className="max-w-[18ch] text-chapter text-balance">
          {m['how.songs_title']()}
        </h2>
        <div className="mt-10 grid gap-4 sm:mt-14 sm:gap-6 lg:grid-cols-2">
          <Songs
            title={m['how.songs_good']()}
            plate="bg-plate-lime"
            icon={<CheckIcon aria-hidden className="mt-1 size-5 shrink-0" />}
            items={[m['how.good_studio'](), m['how.good_one'](), m['how.good_tempo']()]}
          />
          <Songs
            hard
            title={m['how.songs_hard']()}
            plate="bg-plate-pink"
            icon={<MinusIcon aria-hidden className="mt-1 size-5 shrink-0" />}
            items={[
              m['how.hard_live'](),
              m['how.hard_distortion'](),
              m['how.hard_guitars'](),
              m['how.hard_speech'](),
            ]}
          />
        </div>
      </Section>

      <Section
        labelledBy="how-questions"
        ground="panel"
        className="grid gap-x-16 gap-y-10 lg:grid-cols-[1fr_1.6fr]"
      >
        <h2 id="how-questions" className="text-chapter text-balance">
          {m['home.questions_title']()}
        </h2>
        <Questions
          items={[
            { q: m['how.q_start'](), a: m['how.a_start']() },
            { q: m['how.q_switch'](), a: m['how.a_switch']() },
            { q: m['how.q_wrong'](), a: m['how.a_wrong']() },
            { q: m['how.q_private'](), a: m['how.a_private']() },
            { q: m['how.q_print'](), a: m['how.a_print']() },
          ]}
        />
      </Section>

      <Section
        labelledBy="how-close"
        className="grid items-center gap-x-16 gap-y-14 lg:grid-cols-2"
      >
        <div className="flex flex-col items-start">
          <h2 id="how-close" className="max-w-[14ch] text-show text-balance">
            {m['how.close_title']()}
          </h2>
          <WayIn signedIn={signedIn} className="mt-9 max-sm:w-full" />
        </div>
        <Stack closed className="mx-auto max-w-xl" />
      </Section>
    </>
  )
}

function Cells({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ul className="grid gap-x-10 gap-y-8 md:grid-cols-3">
      {items.map(({ title, body }) => (
        <li key={title} className="border-t border-border pt-6">
          <h3 className="text-heading">{title}</h3>
          <p className="mt-2 max-w-[38ch] text-lead text-pretty text-muted-foreground">{body}</p>
        </li>
      ))}
    </ul>
  )
}

function Songs({
  title,
  plate,
  icon,
  items,
  hard = false,
}: {
  title: string
  plate: string
  icon: ReactNode
  items: string[]
  hard?: boolean
}) {
  return (
    <div className={cn('flex flex-col rounded-tile px-6 py-10 sm:p-12', plate)}>
      <Recording hard={hard} />
      <h3 className="mt-10 text-scene">{title}</h3>
      <ul className="mt-5 flex flex-col gap-2.5 text-lead">
        {items.map((item) => (
          <li key={item} className="flex gap-3">
            {icon}
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}
