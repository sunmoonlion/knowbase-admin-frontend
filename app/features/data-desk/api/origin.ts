'use client'

import { z } from 'zod'
import { randomUUID } from '@/lib/browser/random-uuid'
import { useReview, type Contract, type Scope } from './review'

import { source } from '../model/source'
const review = z.object({
  case: z.uuid(),
  revision: z.number(),
  rule: z.string(),
  policy: z.string(),
  received_policy: z.string(),
  kind: z.string(),
  description: z.string().nullable(),
  normalized: z.record(z.string(), z.string()),
  reason: z.string(),
  can_supplement: z.boolean(),
  required: z.array(z.string()),
  missing: z.array(z.string()),
  incoming: source,
  prior: source.nullable(),
})
const outcome = z.enum(['new', 'correction', 'forward', 'return'])
const assessment = z.object({ review, outcome, preview: z.string().regex(/^[a-f0-9]{64}$/) })
const receipt = z.object({
  operation: z.uuid(),
  case: z.uuid(),
  revision: z.number(),
  outcome,
  handoff: z.uuid(),
  material: z.uuid().nullable(),
  version: z.number().nullable(),
  at: z.iso.datetime({ offset: true }),
})
type Decision = {
  reason: string
  evidence: string
  action: 'supplement' | 'return'
  additions: Record<string, string>
  revision: number
  operation: string
}
const contract: Contract<
  z.infer<typeof review>,
  Decision,
  z.infer<typeof assessment>,
  z.infer<typeof receipt>
> = {
  topic: 'origin',
  review,
  assessment,
  receipt,
  matches: (_, res, v) => res.review.case === v.case && res.review.revision === v.revision,
  accepts: (res, r) => res.outcome === r.outcome,
}
export function useOrigin(scope: Scope) {
  const state = useReview(scope, contract)
  const { query, pending } = state
  const { id, revision } = scope
  function preview(form: FormData) {
    if (!id || !revision || !query.data || pending) return
    const addition = form.get('action') === 'supplement'
    const request: Decision = {
      action: addition ? 'supplement' : 'return',
      reason: String(form.get('reason')),
      evidence: String(form.get('evidence')),
      revision,
      operation: randomUUID(),
      additions: addition
        ? Object.fromEntries(query.data.missing.map((k) => [k, String(form.get(k))]))
        : {},
    }
    return state.preview(request)
  }
  return { ...state, preview }
}
