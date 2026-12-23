import { Asked, Close } from './home/end'
import { Hero } from './home/hero'
import { Parts } from './home/parts'
import { Practise } from './home/practise'
import { Read } from './home/read'
import { Page } from './page-kit'

// Home (27 §3.1): what Splitune does to a song, in the order a musician asks. It comes apart
// (hero.tsx), your part is written out (read.tsx), the hard bar slows down (practise.tsx), your
// instrument is there and scores this much (parts.tsx); then four questions and the way in
// (end.tsx). One riff runs through all of it (band.ts), so what is heard, drawn and written is the
// same music. The headline never animates: it is the LCP element (10 §9).
export function Home({ signedIn }: { signedIn: boolean }) {
  return (
    <Page>
      <Hero signedIn={signedIn} />
      <Read />
      <Practise />
      <Parts />
      <Asked />
      <Close signedIn={signedIn} />
    </Page>
  )
}
