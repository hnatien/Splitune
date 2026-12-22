// Python advisories accepted after review (17-security.md §7), per exact package version: a new
// pin is audited again. With `ids`, only those advisories: a new one on the same version still
// fails. Everything else pip-audit reports fails `pnpm audit:deps`.
export const ACCEPTED = {
  'transformers@4.45.1': {
    reason: [
      'Only YourMT3+ (the yourmt3 extra of stage_notes) imports it. Production runs that for piano',
      'on the mixture, when a song has no piano stem. The advisories concern',
      'loading untrusted checkpoints/tokenizers and tokenizer ReDoS; the worker loads only pinned,',
      "hash-checked weights and never user-supplied models. YourMT3's code needs 4.45 internals.",
    ].join(' '),
  },
  // Remove once a fixed pillow is out.
  'pillow@13.0.0': {
    ids: ['CVE-2026-137940'],
    reason: [
      'No fixed version yet (2026-12-22). A crash in ImageMath, which nothing here or in the locked',
      'environments imports: pillow is only a dependency of torchvision and matplotlib, and the',
      'worker opens no images.',
    ].join(' '),
  },
}

const accepts = (key, id) => {
  const entry = ACCEPTED[key]
  return entry !== undefined && (entry.ids === undefined || entry.ids.includes(id))
}

/** pip-audit's JSON report → the vulnerabilities not accepted above. */
export function unaccepted(report) {
  return report.dependencies.flatMap((dependency) => {
    const key = `${dependency.name}@${dependency.version}`
    return (dependency.vulns ?? [])
      .filter((vuln) => !accepts(key, vuln.id))
      .map((vuln) => ({ package: key, id: vuln.id, fix: vuln.fix_versions ?? [] }))
  })
}
