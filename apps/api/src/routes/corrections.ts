import { CorrectionOp, type CorrectionsBatchInput } from '@splitune/contracts'
import type { z } from 'zod'
import { apiError } from '../errors.ts'
import { authed, userRateLimit } from '../procedures.ts'

// Each op stands alone (12 §4): one the server can't take never drops the learner's others.
export function checkOps(ops: z.infer<typeof CorrectionsBatchInput>['ops']) {
  const accepted: { clientOpId: string; op: z.infer<typeof CorrectionOp> }[] = []
  const rejected: { client_op_id: string; code: 'invalid_op' }[] = []
  for (const { client_op_id, op } of ops) {
    const parsed = CorrectionOp.safeParse(op)
    if (parsed.success) accepted.push({ clientOpId: client_op_id, op: parsed.data })
    else rejected.push({ client_op_id, code: 'invalid_op' })
  }
  return { accepted, rejected }
}

// Corrections overlay (05 "Corrections overlay"): ops per artefact in rev order. Appends are
// idempotent on client_op_id, so the web app's offline queue can replay a batch safely.
export const corrections = {
  listCorrections: authed.artefacts.listCorrections.handler(async ({ context, input }) => {
    const { deps, userId } = context
    if (!(await deps.repos.artefacts.get(userId, input.id))) throw apiError('not_found')
    const rows = await deps.repos.corrections.listSince(userId, input.id, input.after_rev ?? 0)
    return {
      ops: rows.map((row) => ({
        rev: row.rev,
        client_op_id: row.clientOpId,
        op: row.op,
        created_at: row.createdAt.toISOString(),
      })),
    }
  }),

  applyCorrections: authed
    .use(userRateLimit('corrections'))
    .artefacts.applyCorrections.handler(async ({ context, input }) => {
      const { deps, userId } = context
      const { accepted, rejected } = checkOps(input.ops)
      const result = await deps.repos.corrections.append(userId, input.id, accepted)
      if (!result) throw apiError('not_found')
      // Replayed ops keep the rev they were first stored with.
      const ids = accepted.map((o) => o.clientOpId)
      const stored = await deps.repos.corrections.revsOf(userId, input.id, ids)
      return {
        applied: ids.flatMap((id) => {
          const rev = stored.get(id)
          return rev === undefined ? [] : [{ client_op_id: id, rev }]
        }),
        rejected,
      }
    }),
}
