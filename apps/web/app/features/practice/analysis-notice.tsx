import { Link } from '@tanstack/react-router'
import { RotateCwIcon } from 'lucide-react'
import { useState } from 'react'
import { client } from '@/lib/api'
import { m } from '@/lib/i18n'
import { stageFailureMessage } from '@/lib/reasons'
import { Button, buttonVariants } from '@/ui/button'
import { InlineError } from '@/ui/status-message'
import { analysisFailures } from './analysis-status'
import { usePractice } from './practice-context'

// What the paper says when the song has no finished analysis to show (27 §3.11, 29 §6): the run
// failed or was stopped, or the song's file never arrived. A running analysis never gets here:
// its route shows the waiting screen. Loads with the placeholder, outside the route's JS budget.

export function AnalysisNotice({ compact = false }: { compact?: boolean }) {
  const { data } = usePractice()
  const { song, upload, analysis } = data
  const [retrying, setRetrying] = useState(false)
  const status = analysis.data?.status
  const failed = status === 'failed' || status === 'cancelled'

  const retry = async () => {
    if (!analysis.data) return
    setRetrying(true)
    try {
      await client.analyses.rerun({ id: analysis.data.id })
      await song.refetch()
    } finally {
      setRetrying(false)
    }
  }

  const notice = failed ? (
    <Failure retrying={retrying} onRetry={retry} />
  ) : (
    !analysis.data &&
    !upload &&
    song.isSuccess && <InlineError tone="info" title={m['practice.not_uploaded']()} />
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

// Reasons that lie in the file itself: running the analysis again can't fix them, another file can.
const UNREADABLE = new Set(['unsupported_media', 'decode_failed', 'decode_timeout', 'audio_empty'])

// A failed run (27 §3.11): what happened and why in one unboxed message, the reason and that it
// used no analysis below the title, then what can fix it (Try again, or Choose another file when
// the file itself can't be read) and the way back. The song's own audio still plays, so Play stays
// the screen's filled control.
function Failure({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  const { data } = usePractice()
  const failure = analysisFailures(data)[0]
  const said = failure ? stageFailureMessage(failure) : ''
  // The catch-all already names what failed in the title.
  const reason = said === m['analysis.failed']() ? '' : said
  const unused = m['library.didnt_use']()
  const description = reason.endsWith(unused) ? reason : [reason, unused].filter(Boolean).join(' ')
  const unreadable = UNREADABLE.has(failure?.errorCode ?? '')
  return (
    <InlineError
      title={m['analysis.failed_title']()}
      description={description}
      actions={
        <>
          {unreadable ? (
            <Link
              to="/library"
              search={{ add: 'file' }}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m['import.choose_another']()}
            </Link>
          ) : (
            <Button variant="outline" loading={retrying} onClick={onRetry}>
              <RotateCwIcon aria-hidden />
              {m['common.try_again']()}
            </Button>
          )}
          <Link to="/library" className={buttonVariants({ variant: 'quiet' })}>
            {m['practice.back_to_library']()}
          </Link>
        </>
      }
    />
  )
}
