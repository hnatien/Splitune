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

/** A loop that is to have a clip of its own and has none yet. */
interface NewLoop {
  /** What the clip starts with, as last set. */
  settings: Settings
  sending: boolean
  /** Its bars were changed while it was being sent. */
  changed: (() => LoopFields) | undefined
  /** The learner cleared it, or picked a clip instead. */
  dropped: boolean
}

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
  // Until this loop's clip is made, `current` is still the clip before it: what is set meanwhile
  // waits for the new one.
  let coming: NewLoop | undefined
  let ladderWaits = false
  let loopTimer: ReturnType<typeof setTimeout> | undefined
  let ladderTimer: ReturnType<typeof setTimeout> | undefined
  // Names given here, which the list may not say yet: a named clip is never reused.
  const named = new Set<string>()

  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey(songId) })
  const listed = () =>
    queryClient.getQueryData<ClipList>(listKey(songId))?.items.find((clip) => clip.id === current)

  const saveLadder = () => {
    clearTimeout(ladderTimer)
    ladderTimer = setTimeout(() => {
      ladderWaits = current === null || coming !== undefined
      if (current === null || coming) return
      void client.loops
        .update({ id: songId, loop_id: current, trainer: trainer() })
        .then((saved) =>
          patchClips(queryClient, songId, (items) =>
            items.map((clip) =>
              clip.id === saved.id ? { ...clip, trainer: saved.trainer } : clip,
            ),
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

  const saveSettings = (settings: Partial<Settings>) => {
    if (coming) {
      coming.settings = { ...coming.settings, ...settings }
      return
    }
    const clip = listed()
    if (!clip) return
    // In the list at once: the clip may be left and picked again before the server answers.
    patchClips(queryClient, songId, (items) =>
      items.map((item) => (item.id === clip.id ? { ...item, ...settings } : item)),
    )
    void client.loops.update({ id: songId, loop_id: clip.id, ...settings }).then(refresh, refresh)
  }

  const updateLoop = (id: string, fields: () => LoopFields) => {
    void client.loops
      .update({ id: songId, loop_id: id, ...fields() })
      .then(refresh)
      .catch(() => undefined)
  }

  const createClip = async (loop: NewLoop, fields: () => LoopFields): Promise<void> => {
    const { settings } = loop
    loop.sending = true
    loop.changed = undefined
    const saved = await client.loops
      .create({ id: songId, ...fields(), ...settings })
      .catch(() => undefined)
    loop.sending = false
    if (loop.dropped) return void refresh()
    const { changed } = loop
    if (!saved) return changed && createClip(loop, changed)
    coming = undefined
    patchClips(queryClient, songId, (items) => [
      ...items.filter((clip) => clip.id !== saved.id),
      saved,
    ])
    use(saved.id)
    const { count_in_bars, rest_between } = loop.settings
    if (count_in_bars !== settings.count_in_bars || rest_between !== settings.rest_between) {
      saveSettings(loop.settings)
    }
    if (changed) updateLoop(saved.id, changed)
    else void refresh()
  }

  return {
    /** Loops a saved clip, or none. A loop still to be saved is dropped for it. */
    select(id: string | null) {
      clearTimeout(loopTimer)
      if (coming) coming.dropped = true
      coming = undefined
      use(id)
    },
    /** Saves the loop once its bars have settled: in the unnamed clip being looped, else in a new
     * one that starts with `settings`. `fields` are read when it is sent. */
    saveLoop(fields: () => LoopFields, settings: Settings) {
      clearTimeout(loopTimer)
      const clip = listed()
      if (!coming && clip?.name === null && !named.has(clip.id)) {
        loopTimer = setTimeout(() => updateLoop(clip.id, fields), LOOP_DEBOUNCE_MS)
        return
      }
      const loop: NewLoop = coming ?? {
        settings,
        sending: false,
        changed: undefined,
        dropped: false,
      }
      loop.settings = settings
      coming = loop
      loopTimer = setTimeout(() => {
        if (loop.sending) loop.changed = fields
        // Its clip was made while the bars settled.
        else if (coming !== loop && current !== null) updateLoop(current, fields)
        else void createClip(loop, fields)
      }, LOOP_DEBOUNCE_MS)
    },
    /** Saves the ladder as it stands shortly, or as soon as the loop has a clip. */
    saveLadder,
    /** Saves a setting on the clip being looped, or with the loop when it gets one. */
    saveSettings,
    /** Names the clip being looped, which keeps it. Rejects when it could not be saved. */
    async name(name: string) {
      const id = current
      if (id === null) return
      named.add(id)
      try {
        await client.loops.update({ id: songId, loop_id: id, name })
      } catch (failure) {
        named.delete(id)
        throw failure
      }
      void refresh()
    },
  }
}
