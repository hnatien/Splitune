import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { client, errorCode, errorData, orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { apiErrorMessage } from '@/lib/reasons'
import { reloadMe } from '@/lib/reload-me'
import { toast } from '@/ui/toast'

/** Runs a song's analysis again, or a first full one for a song analysed without stems. The one
 * way every "Try again" and "Analyse again" does it, so a refusal is always said (27 §5.6). */
export function useAnalyse(songId: string, latestId: string | undefined) {
  const queryClient = useQueryClient()
  const router = useRouter()
  return useMutation({
    mutationFn: async (kind: 'rerun' | 'full') =>
      kind === 'full' || latestId === undefined
        ? client.analyses.create({ song_id: songId, type: 'full' })
        : client.analyses.rerun({ id: latestId }),
    onSuccess: async () => {
      toast.add({ title: m['library.analysis_started'](), type: 'success' })
      void queryClient.invalidateQueries({ queryKey: orpc.songs.list.key() })
      // The allowances in the shell read route context.
      void reloadMe(queryClient).then(() => router.invalidate())
      // The practice page reads the new run from the song's latest_analysis, not the list. Waited
      // for, so the button that started it is busy until the page has moved on.
      await queryClient.invalidateQueries({
        queryKey: orpc.songs.get.queryKey({ input: { id: songId } }),
      })
    },
    onError: (error) =>
      toast.add({ title: apiErrorMessage(errorCode(error), errorData(error)), type: 'error' }),
  })
}
