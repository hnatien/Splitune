import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { NotFoundMessage } from '../system/error-page'
import { legalPages, UPDATED } from './legal-content'
import { Page, Rail, SITE } from './page-kit'
import { useCurrentSection } from './use-current-section'

// Legal pages (27 §3.2): the public pages' column and type, with nothing to sell. The title and
// its date on the leading edge; then the sections in one reading column under hairlines, beside
// a rail that names the section being read from 1024 px. Section heads are a step above the
// body, so they never outweigh their one or two sentences; a line of the body holds about 70
// characters. No band, no picture, no close.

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
    <Page>
      <div className={cn(SITE, 'pt-14 pb-24 sm:pt-20 sm:pb-32 lg:pb-40')}>
        <header className="flex flex-col items-start gap-5">
          <h1 className="text-show text-balance">{`${content.title}.`}</h1>
          <p className="text-body text-muted-foreground">
            {m['legal.updated']({ date: UPDATED_DATE.format(UPDATED) })}
          </p>
        </header>
        <div className="grid gap-x-16 pt-14 sm:pt-20 lg:grid-cols-12">
          <div className="max-lg:hidden lg:col-span-3">
            <Rail
              label={m['legal.toc']()}
              steps={content.sections.map(({ id, title }) => ({ id, name: title }))}
              current={current}
              numbered={false}
            />
          </div>
          <article className="flex min-w-0 flex-col border-t border-border-strong lg:col-span-8 lg:col-start-5">
            {content.sections.map((section) => (
              // With the page's scroll padding (styles.css) a section opened by its link lands
              // level with the rail, not under the tail of the one before.
              <section
                key={section.id}
                id={section.id}
                className="flex scroll-mt-10 flex-col gap-3 border-b border-border py-8 sm:py-10"
              >
                <h2 className="text-heading">{section.title}</h2>
                <p className="max-w-[50ch] text-lead text-pretty">{section.body}</p>
              </section>
            ))}
          </article>
        </div>
      </div>
    </Page>
  )
}

/** An unknown legal page: the app's 404 message (27 §3.11) on the site's leading edge, without its code. */
export function UnknownLegalPage() {
  return (
    <Page>
      <div className={SITE}>
        <NotFoundMessage code={false} />
      </div>
    </Page>
  )
}
