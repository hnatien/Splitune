import { expect, it } from 'vitest'
import { JOBS, type Model, modelsByJob, shortName } from './about-models'

declare const __SPLITUNE_BUILD__: { models: Model[] }

const { models } = __SPLITUNE_BUILD__

it('has a job for every stage a model in the register is used in', () => {
  const known: string[] = JOBS.flatMap((job) => [...job.stages])
  expect(models.length).toBeGreaterThan(0)
  expect(models.flatMap((model) => model.usedIn).filter((stage) => !known.includes(stage))).toEqual(
    [],
  )
})

it('puts a model that does two jobs under both', () => {
  const both = { name: 'Both', version: '1', url: '', usedIn: ['notes.guitar', 'notes.vocals'] }
  expect(modelsByJob([both]).map((job) => job.id)).toEqual(['guitar', 'vocals'])
})

it('shortens a name without making two models of one job look the same', () => {
  expect(shortName('Basic Pitch (ICASSP 2022) note transcription, bundled ONNX export')).toBe(
    'Basic Pitch',
  )
  for (const job of modelsByJob(models)) {
    const names = job.models.map((model) => shortName(model.name))
    expect(new Set(names).size).toBe(names.length)
  }
})

it('links every model to where it comes from', () => {
  for (const model of models) expect(model.url, model.name).toMatch(/^https:\/\//)
})
