import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { RotateCwIcon } from 'lucide-react'
import { orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { canRetry, endingFailure, stageFailureMessage } from '@/lib/reasons'
import { Button, buttonVariants } from '@/ui/button'
import { InlineError } from '@/ui/status-message'
import { useAnalyse } from '../library/use-analyse'
import { analysisFailures } from './analysis-status'
import { usePractice } from './practice-context'

// What the paper says when the song has no finished analysis to show (27 §3.11, 29 §6): the run
// failed or was stopped, or the song's file never arrived. A running analysis never gets here:
// its route shows the waiting screen. Loads with the placeholder, outside the route's JS budget.

export function AnalysisNotice({ compact = false }: { compact?: boolean }) {
  const { data } = usePractice()
  const { song, upload, analysis } = data
  const status = analysis.data?.status
  const failed = status === 'failed' || status === 'cancelled'

  const notice = failed ? (
    <Failure />
  ) : (
    !analysis.data &&
    !upload &&
    song.isSuccess &&
    (song.data.uploading ? (
      <Elsewhere songId={song.data.id} />
    ) : (
      <InlineError tone="info" title={m['practice.not_uploaded']()} />
    ))
  )
  if (compact) {
    return (
      <div data-slot="analysis-notice-compact" className="flex w-full flex-col gap-2">
        {notice}
      </div>
    )
  }
  return (
    <div className="relative flex w-full flex-col items-center px-4 pt-5 sm:px-7">
      <div className="flex w-full max-w-140 flex-col gap-6">{notice}</div>
    </div>
  )
}

/** Another tab or device is sending the file (13 §2): the song opens here once it is in. */
function Elsewhere({ songId }: { songId: string }) {
  useQuery({
    ...orpc.songs.get.queryOptions({ input: { id: songId } }),
    refetchInterval: 10_000,
  })
  return <InlineError tone="info" title={m['upload.elsewhere']()} />
}

// A failed run (27 §3.11): the reason and that it used no analysis, then what can fix it: running
// it again, or another file when the reason lies in this one.
// The song's own audio still plays, so Play stays the screen's filled control.
function Failure() {
  const { songId, data } = usePractice()
  const analyse = useAnalyse(songId, data.analysis.data?.id)
  const failures = analysisFailures(data)
  const failure = endingFailure(failures)
  const said = failure ? stageFailureMessage(failure) : ''
  // The catch-all already names what failed in the title.
  const reason = said === m['analysis.failed']() ? '' : said
  const unused = m['library.didnt_use']()
  const description = reason.endsWith(unused) ? reason : [reason, unused].filter(Boolean).join(' ')
  return (
    <InlineError
      title={m['analysis.failed_title']()}
      description={description}
      actions={
        <>
          {canRetry(failures) ? (
            <Button
              variant="outline"
              loading={analyse.isPending}
              onClick={() => analyse.mutate('rerun')}
            >
              <RotateCwIcon aria-hidden />
              {m['common.try_again']()}
            </Button>
          ) : (
            <Link
              to="/library"
              search={{ add: 'file' }}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m['import.choose_another']()}
            </Link>
          )}
          <Link to="/library" className={buttonVariants({ variant: 'quiet' })}>
            {m['practice.back_to_library']()}
          </Link>
        </>
      }
    />
  )
}
