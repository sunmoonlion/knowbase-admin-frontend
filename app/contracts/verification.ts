import { z } from 'zod'

export const mode = z.enum(['latest', 'as_of'])
export const change = z.enum(['release', 'correction', 'effective', 'withdrawal', 'expiry'])
export const proof = z.enum(['history', 'manifest', 'sequence', 'snapshot'])
const seconds = z.number().int().min(0).max(2147483647)
const source = z.string().min(1).max(200)
const group = z.strictObject({ sources: source.array().min(1).max(32), combine: z.boolean() })
export const requirements = z.strictObject({
  modes: mode.array().min(1).max(2),
  default_seconds: seconds,
  maximum_seconds: seconds,
  changes: change.array().min(1).max(5),
  evidence: proof.array().min(1).max(4),
  groups: group.array().min(1).max(16),
  allow_known: z.boolean(),
})
const identity = z.strictObject({
  doc_type: z.string().min(1).max(32),
  purpose: z.enum(['delegation', 'test']),
})
const assignment = identity.extend({
  label: z.string(),
  can_edit: z.boolean(),
  can_publish: z.boolean(),
})
export const assignments = assignment.array()
const count = z.number().int().nonnegative()
const impact = z.strictObject({
  materials: count,
  methods: count,
  pending: count,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
})
export const decision = identity.extend({
  operation: z.uuid(),
  proposal: z.uuid(),
  revision: count.positive(),
  action: z.enum(['save', 'publish', 'retire']),
  reason: z.string().min(1).max(500),
  requirements,
  impact,
  decided_at: z.iso.datetime({ offset: true }),
})
export const preview = assignment.extend({
  revision: count,
  impact,
  active: decision.nullable(),
  last: decision.nullable(),
  contributed: z.boolean(),
})
export type Rule = z.infer<typeof requirements>
export type Assignment = z.infer<typeof assignment>
export type Decision = z.infer<typeof decision>
export type Preview = z.infer<typeof preview>
export type Change = {
  expected: number
  impact: string
  reason: string
} & ({ action: 'save'; requirements: Rule } | { action: 'publish' | 'retire' })
