import type { LoopClip } from '@splitune/contracts'
import type { QueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { client, orpc } from '@/lib/api'
import type { Trainer } from './ladder'

// The loop being practised is kept as a clip (12 §5), so it survives a reload: an unnamed clip is
// reused for the next loop instead of piling up. Every save but a name is quiet: one that fails
// (offline) leaves the clip as it was stored.

export type Clip = z.infer<typeof LoopClip>
type ClipList = { items: Clip[] }

/** A loop's bars and times, and its ladder where the learner has one to use. */
type LoopFields = Pick<
  Clip,
  'start_bar' | 'start_beat' | 'end_bar' | 'end_beat' | 'start_s' | 'end_s'
> & { trainer?: Trainer | null }
/** What a clip starts with besides its bars. */
type Settings = Pick<Clip, 'count_in_bars' | 'rest_between'>

const LOOP_DEBOUNCE_MS = 500
const LADDER_DEBOUNCE_MS = 300

const listKey = (songId: string) => orpc.loops.list.queryKey({ input: { id: songId } })

/** Changes the song's clips on screen, without asking the server for them again. */
export function patchClips(
  queryClient: QueryClient,
  songId: string,
  change: (items: Clip[]) => Clip[],
) {
  queryClient.setQueryData(
    listKey(songId),
    (list: ClipList | undefined) => list && { items: change(list.items) },
  )
}

export function createClipSaver(
  songId: string,
  queryClient: QueryClient,
  {
    trainer,
    onClip,
  }: {
    /** The ladder and the place on it when it is asked, null without one. */
    trainer: () => Trainer | null
    /** The loop is this clip from now on; null when it is none. */
    onClip: (id: string | null) => void
  },
) {
  let current: string | null = null
  let loopTimer: ReturnType<typeof setTimeout> | undefined
  let ladderTimer: ReturnType<typeof setTimeout> | undefined
  // The loop's clip may still be on its way to the server: its ladder is saved once it has an id.
  let ladderWaits = false

  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey(songId) })
  const listed = () =>
    queryClient.getQueryData<ClipList>(listKey(songId))?.items.find((clip) => clip.id === current)

  const saveLadder = () => {
    clearTimeout(ladderTimer)
    ladderTimer = setTimeout(() => {
      ladderWaits = current === null
      if (current === null) return
      void client.loops
        .update({ id: songId, loop_id: current, trainer: trainer() })
        .then((saved) =>
          patchClips(queryClient, songId, (items) =>
            items.map((clip) => (clip.id === saved.id ? saved : clip)),
          ),
        )
        .catch(() => undefined)
    }, LADDER_DEBOUNCE_MS)
  }

  const use = (id: string | null) => {
    current = id
    onClip(id)
    if (id !== null && ladderWaits) saveLadder()
  }

  return {
    /** Loops a saved clip (a loop still to be saved is dropped for it), or none. */
    select(id: string | null) {
      if (id !== null) clearTimeout(loopTimer)
      use(id)
    },
    /** Saves the loop once its bars have settled: in the unnamed clip being looped, else in a new
     * one that starts with `settings`. `fields` are read when it is sent. */
    saveLoop(fields: () => LoopFields, settings: Settings) {
      const clip = listed()
      const reuse = clip?.name === null ? clip.id : undefined
      clearTimeout(loopTimer)
      loopTimer = setTimeout(() => {
        const request = reuse
          ? client.loops.update({ id: songId, loop_id: reuse, ...fields() })
          : client.loops.create({ id: songId, ...fields(), ...settings })
        void request
          .then((saved) => {
            use(saved.id)
            return refresh()
          })
          .catch(() => undefined)
      }, LOOP_DEBOUNCE_MS)
    },
    /** Saves the ladder as it stands shortly, or as soon as the loop has a clip. */
    saveLadder,
    /** Saves a setting on the clip being looped, if there is one. */
    saveSettings(settings: Partial<Settings>) {
      const clip = listed()
      if (!clip) return
      void client.loops.update({ id: songId, loop_id: clip.id, ...settings }).catch(() => undefined)
    },
    /** Names the clip being looped, which keeps it. Rejects when it could not be saved. */
    async name(name: string) {
      if (current === null) return
      await client.loops.update({ id: songId, loop_id: current, name })
      void refresh()
    },
  }
}
