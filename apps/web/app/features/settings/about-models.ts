// The models grouped by what they do for a player (27 §3.9 About), read from the provenance
// register at build time (`models()` in vite.base.ts). about-models.test.ts fails when a model in
// use has a stage that no job here covers.

export type Model = { name: string; version: string; url: string; usedIn: string[] }

/** In the order a song goes through them; `stages` are the register's `used_in` values. */
export const JOBS = [
  { id: 'parts', stages: ['tag', 'separate'] },
  { id: 'chords', stages: ['chords', 'sections'] },
  { id: 'guitar', stages: ['notes.guitar', 'notes'] },
  { id: 'bass', stages: ['notes.bass'] },
  { id: 'piano', stages: ['notes.piano'] },
  { id: 'drums', stages: ['notes.drums'] },
  { id: 'vocals', stages: ['notes.vocals'] },
] as const satisfies readonly { id: string; stages: readonly string[] }[]

export type JobId = (typeof JOBS)[number]['id']

/** Each job with its models; one that does two jobs is under both. */
export function modelsByJob(models: readonly Model[]): { id: JobId; models: Model[] }[] {
  return JOBS.map(({ id, stages }) => ({
    id,
    models: models.filter((model) =>
      model.usedIn.some((stage) => (stages as readonly string[]).includes(stage)),
    ),
  })).filter((job) => job.models.length > 0)
}

/** The register's name without what it adds in brackets or after a comma. */
export const shortName = (name: string) => name.split(/ \(|, /)[0] ?? name
