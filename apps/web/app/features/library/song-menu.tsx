import type { LibrarySong } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { EllipsisIcon, LockIcon } from 'lucide-react'
import { type RefObject, useEffect, useState } from 'react'
import type { z } from 'zod'
import { orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { meQuery } from '@/lib/session'
import { Button } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { nextTier } from '../billing/plans'
import { UpgradeSheet } from '../billing/upgrade-sheet'
import { analysisAvailability } from '../import/analysis-choice'
import { DeleteSongDialog, RenameSongDialog } from './song-dialogs'
import { type CardStatus, songNeed } from './song-status'
import { useAnalyse } from './use-analyse'

type Song = z.infer<typeof LibrarySong>

// What can be done with a song (27 §3.5), the same wherever it is shown. Shift keeps the
// browser's menu.
export function SongMenu({
  song,
  status,
  canAnalyse,
  area,
  className,
}: {
  song: Song
  status: CardStatus
  /** Whether analysing it again can start and can help (useSongState). */
  canAnalyse: boolean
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
  const analyse = useAnalyse(song.id, song.latest_analysis?.id)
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
                  search={{ at: 0, ask: 'part' }}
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
