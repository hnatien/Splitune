import { Navigate, useRouter } from '@tanstack/react-router'
import { EllipsisIcon, Redo2Icon, Undo2Icon } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect } from 'react'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { useOpened } from '@/lib/use-opened'
import { Button } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { WithTooltip } from '@/ui/tooltip'
import { FocusShell } from '../shell/focus-shell'
import { answerIds } from './fix-answers'
import { FixEnd } from './fix-end'
import { useHistoryLabel } from './fix-history'
import { useFixKeys } from './fix-keys'
import { FixPanel } from './fix-panel'
import { useFixPlayer } from './fix-player'
import { type FixSession, useFix, useFixSession } from './fix-session'
import { isPhone, usePracticeLayout } from './layout'
import { useCorrections } from './model/corrections'
import { awaitsPart, isWaiting, songFailed, useSongAnalysis } from './model/data'
import { markReturning, readReturn } from './model/fix-return'
import { NotationPane, useScreen } from './notation-pane'
import { PracticeSession, usePractice } from './practice-context'
import { PracticeLoading } from './practice-loading'
import type { FetchAudio } from './practice-sound'
import { chooseView, usePracticeUi } from './practice-store'
import { SongError } from './song-error'

// The Fix page (12 §4, 27 §3.8): one question at a time about what the transcription is unsure of,
// under the music it is about. See, hear, decide, and on to the next. Its code is this route's
// own; Practice imports none of it (12 §10).

const FixDialogs = lazy(() =>
  import('./fix-dialogs').then((module) => ({ default: module.FixDialogs })),
)
const ShortcutsOverlay = lazy(() =>
  import('./shortcuts-overlay').then((module) => ({ default: module.ShortcutsOverlay })),
)

export interface FixSearch {
  part?: InstrumentName | undefined
  /** 1-based, as `?loop=` (27 §5.3); 0 is the pickup. */
  bar?: number | undefined
  end?: number | undefined
  note?: string | undefined
  chord?: string | undefined
  step?: 'next' | 'previous' | undefined
}

export function FixPage({
  songId,
  search,
  guest = false,
  fetchAudio,
}: {
  songId: string
  search: FixSearch
  guest?: boolean
  /** Stories' stand-in for the network (practice-sound.ts). */
  fetchAudio?: FetchAudio
}) {
  const source = useSongAnalysis(songId)
  if (source.song.isPending) return <PracticeLoading slowText={m['practice.loading']()} />
  if (songFailed(source)) return <SongError song={source.song} guest={guest} />
  // A song still on its way, or never opened, has nothing to fix yet: Practice says why.
  if (isWaiting(source) || awaitsPart(source)) {
    return <Navigate to="/songs/$songId/practice" params={{ songId }} replace />
  }
  return (
    <PracticeSession
      key={songId}
      songId={songId}
      search={{}}
      guest={guest}
      source={source}
      fix={{ part: search.part }}
      {...(fetchAudio ? { fetchAudio } : {})}
    >
      <FixScreen search={search} />
    </PracticeSession>
  )
}

/** Back the way the learner came, so the browser's Back does the same and Practice reads back how
 * it was left (model/fix-return.ts). */
function useBack() {
  const { songId } = usePractice()
  const router = useRouter()
  return useCallback(() => {
    const left = readReturn(songId)
    markReturning(songId)
    if (left && router.history.canGoBack()) router.history.back()
    else void router.navigate({ to: '/songs/$songId/practice', params: { songId }, replace: true })
  }, [router, songId])
}

function FixScreen({ search }: { search: FixSearch }) {
  const practice = usePractice()
  const layout = usePracticeLayout()
  const session = useFixSession(search)
  const player = useFixPlayer(session)
  const back = useBack()
  const { subject } = session
  useFixKeys({ session, player, answers: answerIds(subject), leave: back })
  const showOriginal = usePracticeUi((s) => s.showOriginal)
  const shortcuts = useOpened(usePracticeUi((s) => s.shortcutsOpen))
  const dialog = useFix((s) => s.dialog)
  const dialogs = useOpened(dialog !== null)
  const { paper } = useScreen(layout)

  // The focus sink (12 §8): pedal keys reach the page, never a scroll container's defaults.
  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [])
  // A note is asked about on the tab, also where the song opens on its chords.
  const needsTab = subject?.kind === 'note' && paper !== 'tab' && practice.layers.tab
  useEffect(() => {
    if (needsTab) chooseView('tab')
  }, [needsTab])

  if (!practice.settled) return <PracticeLoading slowText={m['practice.loading']()} />
  const side = layout === 'phone-landscape'
  return (
    <FocusShell
      fill
      exit={practice.guest}
      back={{ label: m['fix.back_to_practice'](), onClick: back }}
      status={<FixBar session={session} />}
    >
      <div className={side ? 'flex min-h-0 flex-1' : 'flex min-h-0 flex-1 flex-col'}>
        <NotationPane
          key={paper}
          interaction="notes"
          selectedNoteId={subject?.kind === 'note' ? subject.note.id : null}
          onBarActivate={session.tapBar}
          onNoteActivate={(noteId) => {
            const note = practice.view?.notes.find((n) => n.id === noteId)
            if (note) session.ask({ kind: 'bar', bar: note.bar, noteId })
          }}
        />
        {showOriginal ? (
          <ShowingOriginal />
        ) : subject ? (
          <FixPanel session={session} player={player} phone={isPhone(layout)} side={side} />
        ) : (
          <FixEnd session={session} onBack={back} />
        )}
      </div>
      <Suspense fallback={null}>
        {dialogs && <FixDialogs dialog={dialog} />}
        {shortcuts && <ShortcutsOverlay page="fix" />}
      </Suspense>
    </FocusShell>
  )
}

/** The transcription as it was before the learner's edits: to look at, not to fix. */
function ShowingOriginal() {
  return (
    <div
      role="status"
      data-slot="fix-original"
      className="flex shrink-0 flex-wrap items-center justify-center gap-x-6 gap-y-3 border-t border-border bg-panel px-4 pt-5 pb-[max(env(safe-area-inset-bottom),--spacing(5))]"
    >
      <p className="text-body text-pretty">{m['fix.showing_original']()}</p>
      <Button
        variant="primary"
        size="practice"
        onClick={() => usePracticeUi.setState({ showOriginal: false })}
      >
        {m['fix.back_to_yours']()}
      </Button>
    </div>
  )
}

function FixBar({ session }: { session: FixSession }) {
  const { data } = usePractice()
  const part = instrumentLabel(data.instrument).toLowerCase()
  // Nothing to undo yet: two dead buttons would only ask a first-time learner what they are for.
  const edited = useCorrections((s) => s.undo.length + s.redo.length > 0)
  const open = (dialog: 'edits' | 'beat') => useFix.setState({ dialog })
  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-label">{m['fix.fix_part']({ part })}</span>
        <span className="truncate text-caption text-muted-foreground max-sm:hidden">
          {data.song.data?.title}
        </span>
      </div>
      {edited && (
        <>
          <HistoryButton which="undo" onClick={session.undo} />
          <HistoryButton which="redo" onClick={session.redo} />
        </>
      )}
      <Button variant="quiet" size="sm" className="max-lg:hidden" onClick={() => open('edits')}>
        {m['edit.history']()}
      </Button>
      <Button variant="quiet" size="sm" className="max-lg:hidden" onClick={() => open('beat')}>
        {m['fix.beat_off']()}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="quiet"
              size="icon"
              className="lg:hidden"
              aria-label={m['practice.more']()}
            />
          }
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => open('edits')}>{m['edit.history']()}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => open('beat')}>{m['fix.beat_off']()}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}

/** Undo or Redo; the tooltip names what it would take back ("Undo: Changed a chord · bar 12"). */
function HistoryButton({ which, onClick }: { which: 'undo' | 'redo'; onClick: () => void }) {
  const none = useCorrections((s) => s[which].length === 0)
  const what = useHistoryLabel(which)
  const undo = which === 'undo'
  const label = undo ? m['editor.undo']() : m['editor.redo']()
  return (
    <WithTooltip
      label={
        what ? (undo ? m['editor.undo_what']({ what }) : m['editor.redo_what']({ what })) : label
      }
      shortcut={
        undo
          ? [m['shortcuts.key_undo_mac'](), m['shortcuts.key_undo']()]
          : [m['shortcuts.key_redo_mac'](), m['shortcuts.key_redo']()]
      }
    >
      <Button
        variant="quiet"
        size="icon"
        aria-label={label}
        aria-keyshortcuts={undo ? 'Meta+Z Control+Z' : 'Meta+Shift+Z Control+Shift+Z'}
        disabled={none}
        onClick={onClick}
      >
        {undo ? <Undo2Icon aria-hidden /> : <Redo2Icon aria-hidden />}
      </Button>
    </WithTooltip>
  )
}
