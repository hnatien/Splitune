import type { AudioInput } from './practice-audio'

// The stems' files (11 §4), each fetched on its own: one that doesn't come is asked for twice more,
// and what has arrived plays without it (27 §3.11).

const RETRIES = 2

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The stems that arrived, in the channels' order. Rejects only when none did. */
export async function loadStems(
  channels: readonly { stemId: string; role: AudioInput['role'] }[],
  fetchStem: (stemId: string) => Promise<ArrayBuffer>,
  signal: AbortSignal,
  backoffMs = 500,
): Promise<AudioInput[]> {
  const load = async ({ stemId, role }: (typeof channels)[number]): Promise<AudioInput> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return { id: stemId, role, bytes: await fetchStem(stemId) }
      } catch (error) {
        if (signal.aborted || attempt >= RETRIES) throw error
        await wait(backoffMs * 2 ** attempt)
      }
    }
  }
  const loads = await Promise.allSettled(channels.map(load))
  const arrived = loads.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  const failed = loads.find((result) => result.status === 'rejected')
  if (arrived.length === 0 && failed) throw failed.reason
  return arrived
}
