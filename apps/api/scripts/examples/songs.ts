import type { ExamplePart, Instrument, Level } from '@splitune/contracts'
import type { z } from 'zod'

// The example songs (13 §1): three for each instrument, one per level, easiest first. Each is a song
// a learner of that instrument is likely to know and want, on the part it is known for, from its
// artist's own upload. `loop` is the phrase practice opens on, in bars as the UI counts them
// (1-based, at most four); without one the build suggests it from the analysis. The song's sleeve is
// apps/web/public/examples/{id}.webp, 640 px square.

export interface ExampleSource {
  id: string
  title: string
  artist: string
  url: string
  instrument: z.infer<typeof Instrument>
  part: z.infer<typeof ExamplePart>
  level: z.infer<typeof Level>
  loop?: readonly [first: number, last: number]
}

const youtube = (id: string) => `https://www.youtube.com/watch?v=${id}`

export const EXAMPLE_SONGS: readonly ExampleSource[] = [
  {
    id: 'knockin-on-heavens-door',
    title: 'Knockin’ on Heaven’s Door',
    artist: 'Bob Dylan',
    url: youtube('rm9coqlk8fY'),
    instrument: 'guitar',
    part: 'rhythm',
    level: 'just_started',
    loop: [1, 2],
  },
  {
    id: 'nothing-else-matters',
    title: 'Nothing Else Matters',
    artist: 'Metallica',
    url: youtube('ozXZnwYTMbs'),
    instrument: 'guitar',
    part: 'riff',
    level: 'few_songs',
    loop: [1, 4],
  },
  {
    id: 'hotel-california',
    title: 'Hotel California',
    artist: 'Eagles',
    url: youtube('dLl4PZtxia8'),
    instrument: 'guitar',
    part: 'riff',
    level: 'returning',
    loop: [1, 4],
  },
  {
    id: 'seven-nation-army',
    title: 'Seven Nation Army',
    artist: 'The White Stripes',
    url: youtube('0J2QdDbelmY'),
    instrument: 'bass',
    part: 'bass_line',
    level: 'just_started',
    loop: [2, 5],
  },
  {
    id: 'under-pressure',
    title: 'Under Pressure',
    artist: 'Queen & David Bowie',
    url: youtube('nbwn21TU4ec'),
    instrument: 'bass',
    part: 'bass_line',
    level: 'few_songs',
    loop: [1, 2],
  },
  {
    id: 'come-together',
    title: 'Come Together',
    artist: 'The Beatles',
    url: youtube('oolpPmuK2I8'),
    instrument: 'bass',
    part: 'bass_line',
    level: 'returning',
    loop: [1, 4],
  },
  {
    id: 'let-it-be',
    title: 'Let It Be',
    artist: 'The Beatles',
    url: youtube('QDYfEBY9NM4'),
    instrument: 'piano',
    part: 'piano_part',
    level: 'just_started',
    loop: [1, 2],
  },
  {
    id: 'someone-like-you',
    title: 'Someone Like You',
    artist: 'Adele',
    url: youtube('22c3_LoIfZQ'),
    instrument: 'piano',
    part: 'piano_part',
    level: 'few_songs',
    loop: [1, 4],
  },
  {
    id: 'clocks',
    title: 'Clocks',
    artist: 'Coldplay',
    url: youtube('PFW2uSCZ0uE'),
    instrument: 'piano',
    part: 'piano_part',
    level: 'returning',
    loop: [1, 4],
  },
  {
    id: 'billie-jean',
    title: 'Billie Jean',
    artist: 'Michael Jackson',
    url: youtube('Kr4EQDVETuA'),
    instrument: 'drums',
    part: 'drum_groove',
    level: 'just_started',
    loop: [1, 4],
  },
  {
    id: 'back-in-black',
    title: 'Back in Black',
    artist: 'AC/DC',
    url: youtube('pAgnJDJN4VA'),
    instrument: 'drums',
    part: 'drum_groove',
    level: 'few_songs',
    loop: [3, 6],
  },
  {
    id: 'smells-like-teen-spirit',
    title: 'Smells Like Teen Spirit',
    artist: 'Nirvana',
    url: youtube('hTWKbfoikeg'),
    instrument: 'drums',
    part: 'drum_groove',
    level: 'returning',
    loop: [5, 8],
  },
  {
    id: 'cant-help-falling-in-love',
    title: 'Can’t Help Falling in Love',
    artist: 'Elvis Presley',
    url: youtube('vGJTaP6anOU'),
    instrument: 'vocals',
    part: 'vocal_melody',
    level: 'just_started',
    loop: [37, 40],
  },
  {
    id: 'perfect',
    title: 'Perfect',
    artist: 'Ed Sheeran',
    url: youtube('iKzRIweSBLA'),
    instrument: 'vocals',
    part: 'vocal_melody',
    level: 'few_songs',
    loop: [35, 38],
  },
  {
    id: 'rolling-in-the-deep',
    title: 'Rolling in the Deep',
    artist: 'Adele',
    url: youtube('bDtjO-R0QSo'),
    instrument: 'vocals',
    part: 'vocal_melody',
    level: 'returning',
    loop: [27, 30],
  },
]
