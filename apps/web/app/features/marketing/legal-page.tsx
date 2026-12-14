import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { legalPages, UPDATED } from './legal-content'
import { GRID, SectionRow, Statement } from './page-kit'
import { useCurrentSection } from './use-current-section'

// Legal pages (27 §3.2): the site's other pages, quieter. The same ground and the same centred
// headline, with the full last-updated date under it; the contents as the row held under the bar
// that Instruments and Help use, the section being read marked in it (aria-current); and a 72 ch
// reading column. Section heads are in the heading role, a step above the body, so they never
// outweigh their one or two sentences.

const UPDATED_DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export function LegalPage({ page }: { page: string }) {
  const content = legalPages()[page]
  const current = useCurrentSection(content?.sections.map((section) => section.id) ?? [])
  if (!content) return null
  return (
    <div className="stage-ground bg-background">
      <header
        className={cn(GRID, 'flex flex-col items-center gap-5 pt-20 pb-12 text-center sm:pt-32')}
      >
        <Statement as="h1" size="headline" claim={`${content.title}.`} />
        <p className="text-body text-muted-foreground">
          {m['legal.updated']({ date: UPDATED_DATE.format(UPDATED) })}
        </p>
      </header>
      <SectionRow
        label={m['legal.toc']()}
        sections={content.sections.map(({ id, title }) => ({ id, name: title }))}
        current={current}
      />
      <article className="mx-auto flex w-full max-w-reading flex-col px-4 pt-6 pb-24 sm:px-6 sm:pb-32">
        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="flex flex-col gap-2 pt-10 lg:pt-12">
            <h2 className="text-heading">{section.title}</h2>
            <p className="text-lead text-pretty">{section.body}</p>
          </section>
        ))}
      </article>
    </div>
  )
}
