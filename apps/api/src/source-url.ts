// Whether two links name the same source (13 §6: a link added twice is offered as the song it
// already is). Only what is certainly the same is folded: tracking parameters, the host's "www.",
// a trailing slash, and the many shapes of a YouTube link.

const TRACKING = /^(utm_.+|si|feature|fbclid|gclid|igshid|pp)$/
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

function youtubeId(url: URL, host: string): string | undefined {
  const path = url.pathname.split('/').filter(Boolean)
  const id =
    host === 'youtu.be'
      ? path[0]
      : !['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)
        ? undefined
        : path[0] === 'watch'
          ? url.searchParams.get('v')
          : ['shorts', 'embed', 'live', 'v'].includes(path[0] ?? '')
            ? path[1]
            : undefined
  return id && YOUTUBE_ID.test(id) ? id : undefined
}

export function sourceKey(raw: string): string {
  const url = new URL(raw)
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const video = youtubeId(url, host)
  if (video !== undefined) return `youtube:${video}`
  const params = [...url.searchParams]
    .filter(([name]) => !TRACKING.test(name))
    .map(([name, value]) => `${name}=${value}`)
    .sort()
  return `${host}${url.pathname.replace(/\/+$/, '')}?${params.join('&')}`
}
