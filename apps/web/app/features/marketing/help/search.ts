// Finding an answer on Help (27 §3.2). Everything is on the page already, so the words typed are
// matched here and nothing is sent anywhere.

type Findable = { q: string; a: string; also?: string }

/** Words that say nothing about the subject of a question. */
const EMPTY = new Set(
  'a about an and are can cant did do does dont for from get have how i in is isnt it its me much my of on or please splitune that the this to what when where which why will with wont work working you your'.split(
    ' ',
  ),
)

const words = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

/** The start of a word is enough while it is typed, and "pedals" finds "pedal". */
const meets = (typed: string, word: string) =>
  word.startsWith(typed) || (word.length > 3 && typed.startsWith(word))

/** How well a word typed is met: as a whole word, as the start of one, or not at all. */
const worth = (typed: string, among: string[], whole: number, start: number) =>
  among.includes(typed) ? whole : among.some((word) => meets(typed, word)) ? start : 0

/**
 * The items that have every word typed, best first: a word counts for more in the question, or among
 * the words people use for it, than somewhere in the answer.
 */
export function search<T extends Findable>(items: readonly T[], query: string): T[] {
  const all = words(query)
  const telling = all.filter((word) => !EMPTY.has(word))
  const typed = telling.length > 0 ? telling : all
  if (typed.length === 0) return []
  return items
    .map((item) => {
      const subject = words(`${item.q} ${item.also ?? ''}`)
      const answer = words(item.a)
      const points = typed.map((word) => worth(word, subject, 5, 4) || worth(word, answer, 1, 1))
      return { item, points: points.includes(0) ? 0 : points.reduce((a, b) => a + b, 0) }
    })
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points)
    .map(({ item }) => item)
}
