import { PlusIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ADD_SONG_KEY, useOpenAddSong } from '../import/add-song-state'
import { glideName } from './song-transition'

// The place on the shelf for the next song (27 §3.5): the drop target's own look (a dashed --edge
// and no fill, as in Add song's file zone) at a cover's size, saying what the page takes; pressing
// it opens Add song. Alone on the shelf it is a band across the page instead of one square.
export function AddSongTile({ wide, alone = false }: { wide: boolean; alone?: boolean }) {
  const openAddSong = useOpenAddSong()
  return (
    <li
      data-slot="add-song-tile"
      data-vt-song="cover"
      style={glideName('cover', 'add')}
      className={cn('flex min-w-0 self-start', alone && 'col-span-full')}
    >
      <button
        type="button"
        aria-keyshortcuts={ADD_SONG_KEY}
        onClick={() => openAddSong()}
        className={cn(
          'group/add flex w-full flex-col items-center justify-center gap-1 rounded-cover border border-dashed border-edge p-4 text-center transition-[background-color,transform] duration-(--duration-fast) hover:bg-hover active:scale-[0.98] active:bg-pressed',
          alone ? 'min-h-40' : 'aspect-square',
        )}
      >
        <PlusIcon
          aria-hidden
          className="mb-1.5 size-7 stroke-[1.5] transition-transform duration-(--duration-slow) ease-standard group-hover/add:rotate-90"
        />
        <span className="text-label text-foreground">{m['library.add_tile']()}</span>
        <span
          className={cn(
            'max-w-56 text-caption text-pretty text-muted-foreground',
            !alone && 'max-sm:hidden',
          )}
        >
          {wide ? m['library.empty_body']() : m['library.empty_body_phone']()}
        </span>
      </button>
    </li>
  )
}
