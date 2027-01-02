import bravuraLicence from '@coderline/alphatab/font/Bravura-OFL.txt?url'
import { Link } from '@tanstack/react-router'
import {
  AudioLinesIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  type LucideIcon,
} from 'lucide-react'
import type * as React from 'react'
import { useState } from 'react'
import { formatDate } from '@/lib/format'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { APP_VERSION } from '@/lib/version'
import { BrandMark } from '@/ui/brand'
import { Button } from '@/ui/button'
import { ChordBoxIcon } from '@/ui/icons'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import { type JobId, type Model, modelsByJob, shortName } from './about-models'
import { releases } from './changelog-content'
import { ChangelogDialog } from './changelog-dialog'
import { SettingRows, SettingSection, SettingsPage } from './setting-row'

// Settings → About (27 §3.9): what this is and which version, then whose work it stands on. The
// models are listed by what they do for a player, each job folded: the names are provenance, not
// learner information. Build facts come from `buildDefines()` in vite.base.ts.

declare const __SPLITUNE_BUILD__: {
  commit: string | null
  builtAt: string
  models: Model[]
}

const REGISTER_URL = 'https://github.com/hnatien/Splitune/tree/dev/compliance/register'

const LINK =
  'inline-flex min-h-target items-center gap-1.5 text-label text-muted-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-(--duration-fast) hover:text-foreground hover:decoration-current'

export function AboutSettings() {
  return (
    <SettingsPage title={m['settings.about']()}>
      <App />
      <Models />
      <Fonts />
      <footer className="flex flex-col gap-1 border-t border-border pt-5">
        <p className="max-w-[60ch] text-body-sm text-pretty text-muted-foreground">
          {m['settings.about_personal']()}
        </p>
        <nav aria-label={m['settings.about_links']()} className="flex flex-wrap gap-x-5">
          <Link to="/help" className={LINK}>
            {m['nav.help']()}
          </Link>
          <Link to="/legal/$page" params={{ page: 'terms' }} className={LINK}>
            {m['legal.terms_title']()}
          </Link>
          <Link to="/legal/$page" params={{ page: 'privacy' }} className={LINK}>
            {m['legal.privacy_title']()}
          </Link>
        </nav>
      </footer>
    </SettingsPage>
  )
}

/** The app as Account shows its owner: the mark, the name, and what there is to know of it. */
function App() {
  const { commit, builtAt } = __SPLITUNE_BUILD__
  const date = formatDate(new Date(builtAt))
  const build = commit
    ? m['settings.about_version']({ version: APP_VERSION, commit, date })
    : m['settings.about_built']({ version: APP_VERSION, date })
  return (
    <section aria-labelledby="app-title" className="-mt-5">
      <div className="flex items-center gap-4 pb-5">
        <BrandMark className="-ml-0.5 size-14" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="app-title" className="text-heading">
            {m['settings.about_app']()}
          </h2>
          <p className="text-body-sm text-muted-foreground">{m['footer.promise']()}</p>
        </div>
      </div>
      <SettingRows className="border-t border-border">
        <Fact title={m['settings.about_version_title']()} value={build}>
          <CopyButton text={`Splitune ${build}`} />
        </Fact>
        <Fact title={m['settings.about_new']()} value={releases()[0]?.intro}>
          <ChangelogDialog
            trigger={
              <Button variant="outline" size="sm" className="-mx-(--pad)">
                {m['settings.about_changes']()}
              </Button>
            }
          />
        </Fact>
      </SettingRows>
    </section>
  )
}

function Fact({
  title,
  value,
  children,
}: {
  title: string
  value: string | undefined
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="text-label">{title}</h3>
        <p className="text-body-sm text-pretty text-muted-foreground tabular-nums">{value}</p>
      </div>
      {children}
    </div>
  )
}

/** The version as text, for someone reporting a problem. */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Button
      variant="outline"
      size="sm"
      className="-mx-(--pad)"
      onClick={copy}
      onBlur={() => setCopied(false)}
    >
      {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      <span aria-live="polite">
        {copied ? m['settings.about_copied']() : m['settings.about_copy']()}
      </span>
    </Button>
  )
}

const JOB_ICON: Record<JobId, LucideIcon> = {
  ...INSTRUMENT_ICON,
  parts: AudioLinesIcon,
  chords: ChordBoxIcon,
}

function jobLabel(id: JobId): string {
  if (id === 'parts') return m['settings.about_job_parts']()
  if (id === 'chords') return m['settings.about_job_chords']()
  return instrumentLabel(id)
}

function Models() {
  return (
    <SettingSection
      id="models"
      title={m['settings.about_models']()}
      description={m['settings.about_models_hint']()}
    >
      <div>
        <SettingRows className="border-y border-border *:py-0">
          {modelsByJob(__SPLITUNE_BUILD__.models).map((job) => (
            <Job key={job.id} id={job.id} models={job.models} />
          ))}
        </SettingRows>
        <a href={REGISTER_URL} target="_blank" rel="noreferrer" className={`${LINK} mt-1`}>
          {m['settings.about_register_link']()}
          <ExternalLinkIcon aria-hidden strokeWidth={1.8} className="size-4" />
        </a>
      </div>
    </SettingSection>
  )
}

function Job({ id, models }: { id: JobId; models: Model[] }) {
  const Icon = JOB_ICON[id]
  return (
    <details className="group/job">
      <summary className="-mx-2 flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-field px-2 transition-colors duration-(--duration-fast) hover:bg-hover focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
        <Icon
          aria-hidden
          strokeWidth={1.8}
          className="size-5 shrink-0 text-muted-foreground group-open/job:text-foreground"
        />
        <span className="min-w-0 flex-1 text-label">{jobLabel(id)}</span>
        <span className="text-body-sm text-muted-foreground tabular-nums">
          {models.length === 1
            ? m['settings.about_model_count_one']()
            : m['settings.about_model_count']({ count: String(models.length) })}
        </span>
        <ChevronRightIcon
          aria-hidden
          strokeWidth={1.8}
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) group-open/job:rotate-90"
        />
      </summary>
      {/* Under the job's name, past its icon. */}
      <ul className="m-0 flex list-none flex-col p-0 pb-3 pl-8">
        {models.map((model) => (
          <li key={model.name}>
            <a
              href={model.url}
              target="_blank"
              rel="noreferrer"
              className="group/model -mx-2 flex min-h-target items-center gap-3 rounded-field px-2 py-1.5 hover:bg-hover focus-visible:-outline-offset-2"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body-sm text-pretty group-hover/model:underline group-hover/model:underline-offset-4">
                  {shortName(model.name)}
                </span>
                <span className="text-caption wrap-anywhere text-muted-foreground">
                  {model.version}
                </span>
              </span>
              <ExternalLinkIcon
                aria-hidden
                strokeWidth={1.8}
                className="size-4 shrink-0 text-muted-foreground"
              />
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

// Font names are names, not copy; every font is SIL OFL 1.1 and its text ships with the app.
const FONTS = [
  {
    name: 'Figtree',
    use: m['settings.about_font_app'],
    licence: '/fonts/Figtree-OFL.txt',
    family: 'var(--font-sans)',
  },
  {
    name: 'JetBrains Mono',
    use: m['settings.about_font_keys'],
    licence: '/fonts/JetBrainsMono-OFL.txt',
    family: 'var(--font-mono)',
  },
  {
    name: 'Atkinson Hyperlegible Next',
    use: m['settings.about_font_reading'],
    licence: '/fonts/AtkinsonHyperlegibleNext-OFL.txt',
    family: '"Atkinson Hyperlegible Next", var(--font-sans)',
  },
  { name: 'Bravura', use: m['settings.about_font_music'], licence: bravuraLicence, family: null },
]

const SPECIMEN = 'Ag'

/** Each font shown in itself over what it is for; the whole specimen opens its licence. */
function Fonts() {
  return (
    <SettingSection
      id="fonts"
      title={m['settings.about_fonts']()}
      description={m['settings.about_fonts_hint']()}
    >
      <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-2 p-0 sm:grid-cols-4">
        {FONTS.map((font) => (
          <li key={font.name}>
            <a
              href={font.licence}
              target="_blank"
              rel="noreferrer"
              className="group/font -mx-2 flex h-full flex-col gap-3 rounded-field px-2 py-3 hover:bg-hover focus-visible:-outline-offset-2"
            >
              <span aria-hidden className="flex h-12 items-center text-display">
                {font.family ? (
                  <span style={{ fontFamily: font.family }}>{SPECIMEN}</span>
                ) : (
                  <Clef />
                )}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-label text-balance group-hover/font:underline group-hover/font:underline-offset-4">
                  {font.name}
                </span>
                <span className="text-body-sm text-muted-foreground">{font.use()}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </SettingSection>
  )
}

/** Bravura's treble clef (SMuFL U+E050) as its outline: the font is far too large for one glyph. */
function Clef() {
  return (
    <svg viewBox="0 -1098 671 1730" fill="currentColor" aria-hidden className="h-full">
      <path
        transform="scale(1 -1)"
        d="M364 -252c-245 0 -364 165 -364 339c0 202 153 345 297 464c12 10 11 12 9 24c-7 41 -14 106 -14 164c0 104 24 229 98 311c20 22 51 48 65 48c11 0 37 -28 52 -50c41 -60 65 -146 65 -233c0 -153 -82 -280 -190 -381c-6 -6 -8 -7 -6 -19l25 -145c3 -18 3 -18 29 -18 c147 0 241 -113 241 -241c0 -113 -67 -198 -168 -238c-14 -6 -15 -5 -13 -17c11 -62 29 -157 29 -214c0 -170 -130 -200 -197 -200c-151 0 -190 98 -190 163c0 62 40 115 107 115c61 0 96 -47 96 -102c0 -58 -36 -85 -67 -94c-23 -7 -32 -10 -32 -17c0 -13 26 -29 80 -29 c59 0 159 18 159 166c0 47 -15 134 -27 201c-2 12 -4 11 -15 9c-20 -4 -46 -6 -69 -6zM80 20c0 -139 113 -236 288 -236c20 0 40 2 56 5c15 3 16 3 14 14l-50 298c-2 11 -4 12 -20 8c-61 -17 -100 -60 -100 -117c0 -46 30 -89 72 -107c7 -3 15 -6 15 -13 c0 -6 -4 -11 -12 -11c-7 0 -19 3 -27 6c-68 23 -115 87 -115 177c0 85 57 164 145 194c18 6 18 5 15 24l-21 128c-2 11 -4 12 -14 4c-47 -38 -93 -75 -153 -142c-83 -94 -93 -173 -93 -232zM470 943c-61 0 -133 -96 -133 -252c0 -32 2 -66 6 -92c2 -13 6 -14 13 -8 c79 69 174 159 174 270c0 55 -27 82 -60 82zM441 117c-12 1 -13 -2 -11 -14l49 -285c2 -12 4 -12 16 -6c56 28 94 79 94 142c0 88 -67 156 -148 163z"
      />
    </svg>
  )
}
