import type { LibrarySong } from '@splitune/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useRouter } from '@tanstack/react-router'
import { EllipsisIcon, LockIcon } from 'lucide-react'
import { type RefObject, useEffect, useState } from 'react'
import type { z } from 'zod'
import { client, errorCode, errorData, orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { apiErrorMessage } from '@/lib/reasons'
import { reloadMe } from '@/lib/reload-me'
import { meQuery } from '@/lib/session'
import { Button } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { toast } from '@/ui/toast'
import { nextTier } from '../billing/plans'
import { UpgradeSheet } from '../billing/upgrade-sheet'
import { analysisAvailability } from '../import/analysis-choice'
import { DeleteSongDialog, RenameSongDialog } from './song-dialogs'
import { type CardStatus, isInProgress, songNeed } from './song-status'

type Song = z.infer<typeof LibrarySong>

/** Runs the song's analysis again, or a first full one for a song analysed without stems. */
export function useAnalyse(song: Song) {
  const queryClient = useQueryClient()
  const router = useRouter()
  return useMutation({
    mutationFn: async (kind: 'rerun' | 'full') => {
      const latest = song.latest_analysis
      if (kind === 'full' || !latest) {
        return client.analyses.create({ song_id: song.id, type: 'full' })
      }
      return client.analyses.rerun({ id: latest.id })
    },
    onSuccess: () => {
      toast.add({ title: m['library.analysis_started'](), type: 'success' })
      void queryClient.invalidateQueries({ queryKey: orpc.songs.list.key() })
      // The practice page reads the new run from the song's latest_analysis, not the list.
      void queryClient.invalidateQueries({
        queryKey: orpc.songs.get.queryKey({ input: { id: song.id } }),
      })
      // The allowances in the shell read route context.
      void reloadMe(queryClient).then(() => router.invalidate())
    },
    onError: (error) =>
      toast.add({ title: apiErrorMessage(errorCode(error), errorData(error)), type: 'error' }),
  })
}

// What can be done with a song (27 §3.5), the same wherever it is shown: from its ⋯ button, or by
// right-clicking anywhere on it (`area`), where the menu opens under the pointer. Shift keeps the
// browser's own menu. Only what applies is listed.
export function SongMenu({
  song,
  status,
  area,
  className,
}: {
  song: Song
  status: CardStatus
  /** The element whose right-click opens this menu. */
  area: RefObject<HTMLElement | null>
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [upgrading, setUpgrading] = useState(false)
  const queryClient = useQueryClient()
  const me = useQuery(meQuery).data
  const analyse = useAnalyse(song)
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.songs.list.key() })

  useEffect(() => {
    const element = area.current
    if (!element) return
    const onContextMenu = (event: MouseEvent) => {
      if (event.shiftKey || event.defaultPrevented) return
      event.preventDefault()
      setPoint({ x: event.clientX, y: event.clientY })
      setOpen(true)
    }
    element.addEventListener('contextmenu', onContextMenu)
    return () => element.removeEventListener('contextmenu', onContextMenu)
  }, [area])

  const canAnalyse = song.latest_analysis !== null && !isInProgress(status)
  const lite = song.latest_analysis?.type === 'lite'
  // Stems + tab for a Lite song is a point of action: locked when no full analysis is left, and it
  // then leads to the next plan up (23 §5).
  const fullLocked = lite && me != null && !analysisAvailability(me).full
  const upgradeFull = () => {
    if (fullLocked && nextTier(me)) setUpgrading(true)
    else analyse.mutate('full')
  }

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) setPoint(null)
        }}
      >
        <DropdownMenuTrigger
          render={
            <Button
              variant="quiet"
              size="icon"
              className={className}
              aria-label={m['library.song_menu']({ title: song.title })}
            />
          }
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={point ? 'start' : 'end'}
          sideOffset={point ? 2 : 4}
          anchor={
            point ? { getBoundingClientRect: () => new DOMRect(point.x, point.y) } : undefined
          }
          className="w-60"
        >
          {songNeed(status) === 'ready' && (
            <DropdownMenuItem
              render={
                <Link
                  to="/songs/$songId/practice"
                  params={{ songId: song.id }}
                  search={{ at: 0 }}
                />
              }
            >
              {m['library.from_start']()}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            {m['library.rename']()}
          </DropdownMenuItem>
          {canAnalyse && (
            <DropdownMenuItem onClick={() => (lite ? upgradeFull() : analyse.mutate('rerun'))}>
              {fullLocked && <LockIcon aria-hidden />}
              {lite ? m['library.upgrade_full']() : m['library.analyse_again']()}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
            {m['library.delete']()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameSongDialog
        song={song}
        open={renaming}
        onOpenChange={setRenaming}
        onRenamed={refresh}
      />
      <DeleteSongDialog
        song={song}
        open={deleting}
        onOpenChange={setDeleting}
        onDeleted={refresh}
      />
      <UpgradeSheet
        open={upgrading}
        onClose={() => setUpgrading(false)}
        trigger="lite_song"
        tier={nextTier(me)}
        returnPath="/library"
      />
    </>
  )
}
