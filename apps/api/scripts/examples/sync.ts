// pnpm examples:sync pull|push <folder> [--manifest <file>] [--id <example> …] — copies the files
// of the examples in the manifest between the bucket of the environment and a folder, so a build
// made against one stack can be served by another without analysing again:
//
//   pnpm examples:sync pull ./examples-out          # from the bucket in .env to the folder
//   node --env-file=<other env> apps/api/scripts/examples/sync.ts push ./examples-out
//
// The folder holds the bucket's own keys (assets/examples/{id}/{build}/…). Only what the manifest
// names is read or written: each example's documents and the stem audio its stems.json lists.
// push never deletes, and overwrites nothing whose build folder already has the file.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { Stems } from '@splitune/contracts'
import { ExamplesManifest } from '@splitune/contracts/examples-manifest'
import { createStorage, exampleKey, storageConfigFromEnv } from '@splitune/storage'

const MAX_FILE_BYTES = 200 * 1024 * 1024
const { values, positionals } = parseArgs({
  allowPositionals: true,
  strict: true,
  options: { manifest: { type: 'string' }, id: { type: 'string', multiple: true } },
})
const [mode, folder] = positionals
if ((mode !== 'pull' && mode !== 'push') || !folder) {
  throw new Error('usage: pnpm examples:sync pull|push <folder> [--manifest <file>] [--id <id> …]')
}
const manifestPath = values.manifest ?? join(import.meta.dirname, '../../examples.json')
const manifest = ExamplesManifest.parse(JSON.parse(readFileSync(manifestPath, 'utf8')))
const wanted = values.id ? new Set(values.id) : undefined
const examples = manifest.examples.filter((e) => !wanted || wanted.has(e.id))
if (examples.length === 0) throw new Error('no example of the manifest matches')
const storage = createStorage(storageConfigFromEnv())

const typeOf = (path: string) =>
  path.endsWith('.json') ? 'application/json' : path.endsWith('.webm') ? 'audio/webm' : 'audio/mp4'

/** Reads a file of the example from where this mode takes it: the bucket or the folder. */
async function read(key: string): Promise<Uint8Array> {
  if (mode === 'push') return readFileSync(join(folder as string, key))
  const bytes = await storage.getBytes(key, { maxBytes: MAX_FILE_BYTES })
  if (!bytes) throw new Error(`missing object ${key}`)
  return bytes
}

let files = 0
let bytes = 0
let kept = 0
for (const example of examples) {
  const paths = example.artefacts.map((a) => a.path)
  const stems = example.artefacts.find((a) => a.kind === 'stems')
  if (stems) {
    const key = exampleKey(example.id, example.build, stems.path)
    const doc = Stems.parse(JSON.parse(new TextDecoder().decode(await read(key))))
    paths.push(...doc.stems.flatMap((s) => s.files.map((f) => f.path)))
  }
  for (const path of paths) {
    const key = exampleKey(example.id, example.build, path)
    if (mode === 'push' && (await storage.exists(key))) {
      kept += 1
      continue
    }
    const body = await read(key)
    if (mode === 'pull') {
      const dest = join(folder, key)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, body)
    } else {
      await storage.putBytes(key, body, typeOf(path))
    }
    files += 1
    bytes += body.byteLength
  }
  console.log(`${example.id} (${example.build}): ${paths.length} file(s)`)
}
const mb = (bytes / 1024 / 1024).toFixed(1)
console.log(
  mode === 'pull'
    ? `Pulled ${files} file(s), ${mb} MB, into ${folder}.`
    : `Pushed ${files} file(s), ${mb} MB; ${kept} already there.`,
)
