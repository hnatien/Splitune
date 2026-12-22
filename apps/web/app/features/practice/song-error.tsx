import { errorCode } from '@/lib/api'
import { m } from '@/lib/i18n'
import { apiErrorMessage } from '@/lib/reasons'
import type { useSongAnalysis } from './model/data'
import { PracticeError } from './practice-loading'

/** A song that couldn't be read, on Practice and on the Fix page alike. One that is gone can't be
 * fetched again; anything else is usually the connection. */
export function SongError({
  song,
  guest,
}: {
  song: ReturnType<typeof useSongAnalysis>['song']
  guest: boolean
}) {
  const gone = errorCode(song.error) === 'not_found'
  return (
    <PracticeError
      guest={guest}
      title={gone ? apiErrorMessage('not_found') : m['practice.load_failed']()}
      description={gone ? undefined : m['practice.load_failed_hint']()}
      onRetry={gone ? undefined : () => void song.refetch()}
      retrying={song.isFetching}
      retryLabel={m['common.try_again']()}
      backLabel={guest ? m['nav.exit']() : m['practice.back_to_library']()}
    />
  )
}
