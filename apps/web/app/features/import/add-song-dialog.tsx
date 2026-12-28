import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { LinkIcon, MicIcon, UploadIcon, XIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { client, errorCode, errorData } from '@/lib/api'
import { m } from '@/lib/i18n'
import { apiErrorMessage } from '@/lib/reasons'
import { reloadMe } from '@/lib/reload-me'
import type { MeData } from '@/lib/session'
import { track } from '@/lib/track'
import { useOnline } from '@/lib/use-online'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog'
import { Button } from '@/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog'
import { DropZone } from '@/ui/drop-zone'
import { Field, FieldLabel } from '@/ui/field'
import { Input } from '@/ui/input'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { PopoverContent } from '@/ui/popover-content'
import { InlineError } from '@/ui/status-message'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/tabs'
import { nextTier, type Trigger } from '../billing/plans'
import { UpgradeSheet } from '../billing/upgrade-sheet'
import { type AddTab, rememberTab, usePendingFile } from './add-song-state'
import { AnalysisChoice, type AnalysisKind, analysisAvailability } from './analysis-choice'
import { DuplicateNotice, FileRow, issueText } from './file-row'
import { hashFile } from './hash'
import { isImportableUrl, LINK_FIELD_ID, LinkPanel, type LinkRequest } from './link-panel'
import { isBlocking, preflight } from './preflight'
import { RecordPanel, type Take } from './record-panel'
import { DuplicateSongError, startImport } from './upload-manager'
import { usePickedFile } from './use-picked-file'

const ACCEPT = 'audio/*,video/*,.mp3,.m4a,.wav,.aif,.aiff,.flac,.ogg,.opus,.mp4,.mov,.webm'

const titleOf = (file: File) =>
  file.name
    .replace(/\.[^.]+$/, '')
    .trim()
    .slice(0, 200) || file.name

/** What stops a submit, so it can say so beside the cause and move focus there. */
type Problem =
  | 'no_file'
  | 'file'
  | 'duplicate'
  | 'link'
  | 'no_recording'
  | 'recording'
  | 'allowance'

// Add song (27 §3.6; AddSong and Phone-Add). The tabs stay above the scrolling body so a scroll
// to what a submit points at never hides them. The primary is never disabled in advance: pressed
// too early it says what is missing and moves focus there. It opens Practice at once (27 §2
// "Add a file"); an upload keeps going after the dialog closes.
export default function AddSongDialog({
  me,
  tab: requested,
  open,
  onClose,
  onClosed,
}: {
  me: MeData
  tab: AddTab
  open: boolean
  onClose: () => void
  /** It has faded out and can be unmounted. */
  onClosed: () => void
}) {
  const navigate = useNavigate()
  const online = useOnline()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<AddTab>(requested)
  const available = analysisAvailability(me)
  const [type, setType] = useState<AnalysisKind>(
    available.full ? 'full' : available.lite ? 'lite' : 'full',
  )
  const file = usePickedFile()
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [take, setTake] = useState<Take>()
  const recording = typeof take === 'object' ? take : undefined
  const recordingIssue =
    recording && preflight(recording.file.size, undefined, recording.durationS).find(isBlocking)
  const [link, setLink] = useState<LinkRequest>({ url: '', downloadVideo: true })
  // The song that already came from this link, as the server recognised it.
  const [linkDuplicate, setLinkDuplicate] = useState<string | undefined>()
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  // Closing with a take that isn't in the library yet asks first (27 §3.6): it can't be redone.
  const [discarding, setDiscarding] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const [waitingOnline, setWaitingOnline] = useState(false)
  // The reason outlives the sheet's close, so its words hold while it fades out (26 §10).
  const [upgrade, setUpgrade] = useState<Trigger>('cap_full')
  const [upgrading, setUpgrading] = useState(false)
  const fieldId = useId()
  const head = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)

  const onFile = useCallback(
    (picked: File) => {
      setTab('file')
      setAllowDuplicate(false)
      setFailure(undefined)
      setAttempted(false)
      setTitle(titleOf(picked))
      void file.pick(picked)
    },
    [file.pick],
  )

  // A file dropped anywhere in the app shell (or dropped again while this is open).
  const pending = usePendingFile((s) => s.file)
  useEffect(() => {
    if (!pending) return
    usePendingFile.setState({ file: undefined })
    onFile(pending)
  }, [pending, onFile])

  const changeTab = (value: AddTab) => {
    setTab(value)
    setFailure(undefined)
    setAttempted(false)
    rememberTab(value)
  }

  const reading = tab === 'file' && file.picked?.status === 'reading'
  const problem: Problem | undefined = !(type === 'full' ? available.full : available.lite)
    ? 'allowance'
    : tab === 'file'
      ? !file.picked
        ? 'no_file'
        : file.blocked
          ? 'file'
          : file.picked.duplicateOf && !allowDuplicate
            ? 'duplicate'
            : undefined
      : tab === 'record'
        ? recording
          ? recordingIssue
            ? 'recording'
            : undefined
          : 'no_recording'
        : !isImportableUrl(link.url)
          ? 'link'
          : linkDuplicate
            ? 'duplicate'
            : undefined

  /** Moves focus to what needs the learner: the field, the file's way out, the allowance. */
  const focusProblem = (found: Problem) => {
    const root = body.current
    if (!root) return
    const selector: Record<Problem, string> = {
      link: `#${LINK_FIELD_ID}`,
      allowance:
        '[data-analysis] [data-slot=choice-row]:not([data-disabled]), [data-analysis] [data-slot=inline-error] button',
      no_file: '[data-slot=drop-zone] button',
      file: '[data-slot=file-card] [data-slot=inline-error] button',
      duplicate:
        '[data-slot=file-card] [data-slot=inline-error] button, [data-link] [data-slot=inline-error] button',
      no_recording: '[data-record] button',
      recording: '[data-record] [data-again]',
    }
    const target = root.querySelector<HTMLElement>(selector[found])
    target?.focus()
  }

  // A press that found a problem: focus goes to it once the messages have rendered, so it lands
  // on what they point at. An effect, not a frame callback: a page that is not painting yet (a
  // tab just opened) runs its frames late, and focus stayed on the button.
  const [pressed, setPressed] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: each press asks once
  useEffect(() => {
    if (pressed > 0 && problem) focusProblem(problem)
  }, [pressed])

  const submit = async ({ sameLink = false } = {}) => {
    setFailure(undefined)
    if (problem && !sameLink) {
      setAttempted(true)
      setPressed((count) => count + 1)
      return
    }
    if (!online) {
      setWaitingOnline(true)
      return
    }
    setWaitingOnline(false)
    setSubmitting(true)
    try {
      if (tab === 'link') {
        const accepted = await client.songs.importUrl({
          url: link.url.trim(),
          type,
          download_video: link.downloadVideo,
          ...(sameLink ? { allow_duplicate: true } : {}),
        })
        if ('duplicate_of_song_id' in accepted) {
          setLinkDuplicate(accepted.duplicate_of_song_id)
          setPressed((count) => count + 1)
          return
        }
        void reloadMe(queryClient)
        track('link_import_started', { type })
        await navigate({ to: '/songs/$songId/practice', params: { songId: accepted.song_id } })
        return
      }
      const source = tab === 'record' ? recording?.file : file.picked?.file
      const sha256 = tab === 'record' ? undefined : file.picked?.sha256
      if (!source) return
      const songId = await startImport({
        file: source,
        fileSha256: sha256 ?? (await hashFile(source)),
        title: (tab === 'file' && title.trim()) || titleOf(source),
        artist: tab === 'file' ? artist.trim() || undefined : undefined,
        sourceKind: tab === 'record' ? 'recording' : 'upload',
        type,
        allowDuplicate,
      })
      await navigate({ to: '/songs/$songId/practice', params: { songId } })
    } catch (error) {
      if (error instanceof DuplicateSongError) {
        await navigate({ to: '/songs/$songId/practice', params: { songId: error.songId } })
        return
      }
      setFailure(apiErrorMessage(errorCode(error), errorData(error)))
    } finally {
      setSubmitting(false)
    }
  }

  // "You're offline. We'll start the upload when you're back." (27 §5.6 import.offline)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once when the connection returns
  useEffect(() => {
    if (online && waitingOnline) void submit()
  }, [online, waitingOnline])

  const primaryLabel =
    tab === 'link'
      ? m['import.import_and_analyse']()
      : tab === 'record'
        ? m['import.use_recording']()
        : m['import.start_practising']()

  const tabs: { value: AddTab; label: string; Icon: typeof UploadIcon }[] = [
    { value: 'file', label: m['import.tab_file'](), Icon: UploadIcon },
    { value: 'link', label: m['import.tab_link'](), Icon: LinkIcon },
    { value: 'record', label: m['import.tab_record'](), Icon: MicIcon },
  ]
  const show = (kind: Problem) => attempted && problem === kind

  const close = () => (take ? setDiscarding(true) : onClose())

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => !next && close()}
        onOpenChangeComplete={(next) => !next && onClosed()}
      >
        <DialogContent
          data-slot="add-song"
          initialFocus={() =>
            head.current?.querySelector<HTMLElement>('[data-slot=tabs-trigger][data-active]') ??
            null
          }
          className="flex max-h-[calc(100dvh-4rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-160 max-sm:inset-0 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0"
        >
          <div className="flex shrink-0 items-start gap-3 px-4 pt-[calc(env(safe-area-inset-top)+--spacing(4))] sm:px-6 sm:pt-6">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DialogTitle>{m['import.title']()}</DialogTitle>
              <DialogDescription>{m['import.opens_now']()}</DialogDescription>
            </div>
            <DialogClose
              render={
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label={m['system.close']()}
                  className="-mt-2 -mr-2"
                />
              }
            >
              <XIcon aria-hidden />
            </DialogClose>
          </div>
          <Tabs
            value={tab}
            onValueChange={(value) => changeTab(value as AddTab)}
            className="min-h-0 flex-1 gap-0"
          >
            <div ref={head} className="shrink-0 px-4 pt-4 pb-4 sm:px-6 sm:pt-5">
              <TabsList look="segmented">
                {tabs.map(({ value, label, Icon }) => (
                  <TabsTrigger key={value} value={value}>
                    <Icon aria-hidden />
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <div
              ref={body}
              data-slot="add-song-body"
              className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-6"
            >
              <TabsContent value="file" className="flex flex-col gap-4">
                {file.picked ? (
                  <>
                    <FileRow
                      picked={file.picked}
                      onRemove={() => {
                        file.clear()
                        setTitle('')
                      }}
                      onImportAnyway={() => setAllowDuplicate(true)}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor={`${fieldId}-title`}>
                          {m['import.title_label']()}
                        </FieldLabel>
                        <Input
                          id={`${fieldId}-title`}
                          value={title}
                          maxLength={200}
                          onChange={(event) => setTitle(event.target.value)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${fieldId}-artist`}>
                          {m['import.artist_label']()}{' '}
                          <span className="text-faint-foreground">{m['import.optional']()}</span>
                        </FieldLabel>
                        <Input
                          id={`${fieldId}-artist`}
                          value={artist}
                          maxLength={200}
                          placeholder={m['import.artist_placeholder']()}
                          onChange={(event) => setArtist(event.target.value)}
                        />
                      </Field>
                    </div>
                  </>
                ) : (
                  <>
                    <DropZone
                      prompt={m['import.drop_prompt']()}
                      chooseLabel={m['import.choose_file']()}
                      hint={m['import.formats']()}
                      dropLabel={m['import.drop_here']()}
                      accept={ACCEPT}
                      onFiles={([picked]) => picked && onFile(picked)}
                      className="min-h-48 py-8"
                    />
                    {show('no_file') && <InlineError title={m['import.need_file']()} />}
                  </>
                )}
              </TabsContent>
              <TabsContent value="link" data-link className="flex flex-col gap-4">
                <LinkPanel
                  value={link}
                  onChange={(next) => {
                    if (next.url !== link.url) setLinkDuplicate(undefined)
                    setLink(next)
                  }}
                  checked={show('link')}
                />
                {linkDuplicate && (
                  <DuplicateNotice
                    songId={linkDuplicate}
                    onAddAnyway={() => void submit({ sameLink: true })}
                  />
                )}
              </TabsContent>
              {/* Kept while another tab is open: a take must not go with a look at the others. */}
              <TabsContent value="record" keepMounted data-record className="flex flex-col gap-4">
                <RecordPanel active={tab === 'record'} onTake={setTake} onUseTab={changeTab} />
                {recordingIssue && <InlineError title={issueText(recordingIssue)} />}
                {show('no_recording') && <InlineError title={m['import.need_recording']()} />}
              </TabsContent>
              <div className="mt-6 flex flex-col gap-5 border-t border-border pt-4">
                <div className="flex flex-col gap-2">
                  <AnalysisChoice
                    me={me}
                    type={type}
                    onTypeChange={setType}
                    onSeePlus={(trigger) => {
                      setUpgrade(trigger)
                      setUpgrading(true)
                    }}
                  />
                  {available.full && type !== 'full' && !available.plus && (
                    <InlineError
                      tone="info"
                      title={m['plan.welcome_available']()}
                      actions={
                        <Button onClick={() => setType('full')}>{m['plan.use_it_now']()}</Button>
                      }
                    />
                  )}
                </div>
                {waitingOnline && <InlineError tone="warning" title={m['import.offline']()} />}
                {failure && <InlineError title={failure} />}
              </div>
            </div>
          </Tabs>
          <div className="flex shrink-0 items-center gap-2 border-t border-border px-4 pt-3 pb-[calc(--spacing(3)+env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="link"
                    className="mr-auto px-0 text-muted-foreground hover:text-foreground max-sm:hidden"
                  />
                }
              >
                {m['import.works_best']()}
              </PopoverTrigger>
              <PopoverContent
                aria-label={m['import.works_best']()}
                className="flex flex-col gap-2 text-body-sm"
              >
                <p>{m['import.works_best_with']()}</p>
                <p className="text-muted-foreground">{m['import.has_trouble_with']()}</p>
              </PopoverContent>
            </Popover>
            <DialogClose render={<Button variant="quiet" className="max-sm:hidden" />}>
              {m['common.cancel']()}
            </DialogClose>
            <Button
              variant="primary"
              loading={submitting || reading}
              onClick={() => void submit()}
              className="max-sm:w-full max-sm:[--face:3rem]"
            >
              {primaryLabel}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={open && discarding} onOpenChange={setDiscarding}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m['import.discard_take_title']()}</AlertDialogTitle>
            <AlertDialogDescription>{m['import.discard_take_body']()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="max-sm:flex-col">
            <AlertDialogCancel>{m['import.keep_take']()}</AlertDialogCancel>
            <Button variant="destructiveSolid" onClick={onClose}>
              {m['import.discard_take']()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <UpgradeSheet
        open={upgrading}
        onClose={() => setUpgrading(false)}
        trigger={upgrade}
        tier={nextTier(me)}
        returnPath="/library?add=file"
      />
    </>
  )
}
