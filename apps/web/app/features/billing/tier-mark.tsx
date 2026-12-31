import { cn } from '@/lib/utils'

// The plans' marks wherever the app names a plan (27 §3.10): a sprig drawn in one hand-weight line, its buds note
// heads and its flower a soundhole. It grows with the plan: Free has two buds, Plus four, and
// Ultra's soundhole opens into a rosette. Ink line, grey heads, no colour, so it reads the same
// in both themes; the plan's name says what it is, so the mark is hidden from assistive tech.

type Tier = 'free' | 'plus' | 'ultra'

/** A note head: a small tilted oval, filled grey, at the end of a branch. */
function Head({ x, y }: { x: number; y: number }) {
  return (
    <ellipse
      cx={x}
      cy={y}
      rx={3.1}
      ry={2.4}
      transform={`rotate(-24 ${x} ${y})`}
      className="fill-muted-foreground stroke-foreground"
    />
  )
}

/** The soundhole: a ring round a grey centre. */
function Soundhole() {
  return (
    <>
      <circle cx={24} cy={11} r={6.5} className="fill-none stroke-foreground" />
      <circle cx={24} cy={11} r={2.8} className="fill-muted-foreground stroke-foreground" />
    </>
  )
}

/** The rosette's eight spokes, from the centre's edge to the ring, between the compass points. */
const SPOKES = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4 + Math.PI / 8
  // To a hundredth: sin and cos differ in their last digits between the server and a browser.
  const at = (r: number) => [
    Math.round((24 + r * Math.cos(a)) * 100) / 100,
    Math.round((11 + r * Math.sin(a)) * 100) / 100,
  ]
  const [x1, y1] = at(4.2)
  const [x2, y2] = at(8.5)
  return { d: `M${x1} ${y1}L${x2} ${y2}` }
})

/** Ultra's flower: the soundhole opened into a rosette of eight spokes. */
function Rosette() {
  return (
    <>
      <circle cx={24} cy={11} r={8.5} className="fill-none stroke-foreground" />
      {SPOKES.map(({ d }) => (
        <path key={d} d={d} className="stroke-foreground" />
      ))}
      <circle cx={24} cy={11} r={4.2} className="fill-muted-foreground stroke-foreground" />
    </>
  )
}

export function TierMark({ tier, className }: { tier: Tier; className?: string }) {
  const ultra = tier === 'ultra'
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      fill="none"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('size-12 overflow-visible', className)}
    >
      {/* The stem, a little off true, as a hand draws it. */}
      <path
        d={ultra ? 'M24 46 Q23.3 32 24 19.5' : 'M24 46 Q23.4 31 24 17.5'}
        className="stroke-foreground"
      />
      {tier === 'free' && (
        <>
          <path d="M24 33 Q19 31.5 15.5 28.5" className="stroke-foreground" />
          <path d="M24 33 Q29 31.5 32.5 28.5" className="stroke-foreground" />
          <Head x={14} y={27.5} />
          <Head x={34} y={27.5} />
        </>
      )}
      {tier !== 'free' && (
        <>
          <path d="M24 41 Q18.5 39.5 13.5 35.5" className="stroke-foreground" />
          <path d="M24 41 Q29.5 39.5 34.5 35.5" className="stroke-foreground" />
          <Head x={12} y={34.5} />
          <Head x={36} y={34.5} />
          <path d="M24 30 Q20 28.8 17 26" className="stroke-foreground" />
          <path d="M24 30 Q28 28.8 31 26" className="stroke-foreground" />
          <Head x={15.5} y={25} />
          <Head x={32.5} y={25} />
        </>
      )}
      {ultra ? <Rosette /> : <Soundhole />}
    </svg>
  )
}
