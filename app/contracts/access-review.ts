import { z } from 'zod'

const id = z.uuid()
const revision = z.number().int().positive()
const at = z.iso.datetime({ offset: true })
export const reasons = ['correction', 'security', 'appeal'] as const
export const bases = ['rights', 'privacy', 'safety', 'retention'] as const
export const outcomes = ['confirmed', 'discrepancy', 'incomplete'] as const
export const keys = ['material', 'authorization', 'task', 'call'] as const
export type Filter = { by: (typeof keys)[number]; match: string }
export type Actor = { actor: string; csrf: string }
export type Case = Actor & { id: string; revision: number }

export const receipt = z.strictObject({
  case: id,
  operation: id,
  revision,
  at,
  outcome: z.enum(outcomes),
})
export const referral = receipt.extend({
  origin: id,
  reason: z.enum(reasons),
  outcome: z.enum(outcomes).nullable(),
})
export const decision = z.union([referral, receipt])
export const intervention = referral.extend({
  reason: z.enum(bases),
  outcome: z.enum(['applied', 'released', 'declined', 'forwarded']).nullable(),
})
export type Decision = z.infer<typeof decision> | z.infer<typeof intervention>
const scope = z.strictObject({
  case: id,
  revision,
  received: at,
  origin: id,
  reason: z.enum(reasons),
  beneficiary: z.enum(['public', 'personal']),
  material: id,
  version: revision,
  bytes_used: z.number().int().nonnegative().nullable(),
  quota_bytes: revision.nullable(),
})
export type Scope = z.infer<typeof scope>
const page = z.strictObject({ checked_at: at, after: id.nullable() })
export const cases = page.extend({ items: z.array(scope) })
const label = z.string().nullable()
const entry = z.strictObject({
  id,
  at,
  kind: z.enum(['permission', 'binding', 'read', 'format', 'check']),
  version: revision.nullable(),
  app: label,
  purpose: label,
  basis: label,
  authorization: id.nullable(),
  task: label,
  call: id.nullable(),
  revision: revision.nullable(),
  allowed: label,
  operation: id.nullable(),
  rule: label,
  renditions: z.array(z.strictObject({ kind: z.string(), revision })),
  transfer: z.enum(['denied', 'permitted', 'unverified']),
  current: z.enum(['active', 'scheduled', 'ended', 'expired', 'unverified']),
  until: at.nullable(),
  missing: z.boolean(),
})
export type RecordRow = z.infer<typeof entry>
export const history = page.extend({ scope, items: z.array(entry) })
export const location = z.strictObject({
  case: id,
  revision: z.string().regex(/^[1-9][0-9]{0,8}$/),
})
