import type { Instrument, PlayerState } from '@splitune/contracts'
import type { z } from 'zod'
import { answeredLocally, CSRF_HEADER, client } from '@/lib/api'
import { apiFetch } from '@/lib/api-fetch'

// Resume state (13 §5): speed, position, the selected clip and each part's view and mix, sent
// whole with the song's current part (29 §6) in a debounced PATCH /v1/songs/{id}; a page that goes
// away sends what's pending with keepalive.

export type ResumeState = z.infer<typeof PlayerState>
type Part = z.infer<typeof Instrument>

const DEBOUNCE_MS = 1000

export function createResumeWriter(songId: string) {
  let pending: { player_state: ResumeState; instrument: Part } | undefined
  let latest: typeof pending
  let timer: ReturnType<typeof setTimeout> | undefined
  const send = async () => {
    timer = undefined
    const state = pending
    pending = undefined
    if (!state) return
    try {
      await client.songs.update({ id: songId, ...state })
    } catch {
      // Not saved: the next change sends the whole state again.
    }
  }
  return {
    write(state: ResumeState, instrument: Part) {
      pending = { player_state: state, instrument }
      latest = pending
      clearTimeout(timer)
      timer = setTimeout(() => void send(), DEBOUNCE_MS)
    },
    /** The last state written, sent or not: what the song is saved as. */
    latest: () => latest,
    /** Sends now (pagehide): fetch keepalive outlives the page. */
    flush() {
      if (!pending) return
      clearTimeout(timer)
      timer = undefined
      const state = pending
      pending = undefined
      // Kept on the device (a visitor's example song): no request to outlive the page.
      if (answeredLocally(['songs', 'update'], { id: songId })) {
        void client.songs.update({ id: songId, ...state }).catch(() => undefined)
        return
      }
      const body = JSON.stringify(state)
      void apiFetch(
        new Request(`/v1/songs/${songId}`, {
          method: 'PATCH',
          body,
          keepalive: true,
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
        }),
      ).catch(() => undefined)
    },
    cancel() {
      clearTimeout(timer)
      pending = undefined
    },
  }
}
