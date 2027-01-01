import { z } from 'zod'

const time = z.iso.datetime({ offset: true })
const id = z.uuid()
const positive = z.number().int().positive()
export const kinds = ['source', 'original', 'text', 'pages', 'table'] as const
export type Kind = (typeof kinds)[number]
const pins = z.partialRecord(z.enum(kinds), id)
const cmd = { operation: id, revision: positive }
export const purposes = ['correction', 'appeal', 'security'] as const
export const reviewReasons = ['necessary', 'narrowed', 'wrong_scope', 'insufficient'] as const
const application = z.strictObject({
  ...cmd,
  version: positive,
  purpose: z.enum(purposes),
  fields: pins,
  minutes: positive.max(60),
  export: z.boolean(),
})
const approval = z.strictObject({
  ...cmd,
  at: time,
  expires: time.nullable(),
  outcome: z.enum(['approve', 'return']),
  reason: z.enum(reviewReasons),
  fields: z.array(z.enum(kinds)),
  minutes: z.number().int().min(0).max(60),
  export: z.boolean(),
})
const ended = z.strictObject({
  operation: id.nullable(),
  at: time,
  reason: z.enum(['completed', 'withdrawn', 'risk', 'revoked']),
})
const access = z.strictObject({
  operation: id,
  at: time,
  field: z.enum(kinds),
  action: z.enum(['view', 'export']),
  part: z.number().int().nonnegative(),
  size: z.number().int().nonnegative(),
  more: z.boolean(),
})
export const record = z
  .strictObject({
    case: id,
    origin: id,
    material: id,
    submitted: time,
    application,
    decision: approval.nullable(),
    ended: ended.nullable(),
    state: z.enum(['pending', 'approved', 'ended', 'expired', 'returned', 'invalid']),
    checked: time,
    latest: access.nullable(),
    count: z.number().int().nonnegative(),
  })
  .refine((r) => {
    const d = r.decision
    if ((r.state === 'ended') !== !!r.ended || (r.state === 'pending' && d)) return false
    if (
      r.state === 'approved' &&
      (!d?.expires || d.outcome !== 'approve' || Date.parse(d.expires) <= Date.parse(r.checked))
    )
      return false
    if (!d) return !['expired', 'returned'].includes(r.state)
    if (d.outcome === 'return')
      return !d.export && !d.fields.length && !d.expires && r.state === 'returned'
    return (
      !!d.expires &&
      d.fields.length > 0 &&
      d.fields.every((k) => !!r.application.fields[k]) &&
      d.minutes > 0 &&
      d.minutes <= r.application.minutes &&
      (!d.export || r.application.export) &&
      Date.parse(d.expires) <= Date.parse(d.at) + d.minutes * 60000
    )
  })
export const workspace = z.discriminatedUnion('eligible', [
  z.strictObject({ eligible: z.literal(false) }),
  z.strictObject({
    eligible: z.literal(true),
    material: id,
    version: positive,
    fields: pins,
    export: z.boolean(),
    request: record.nullable(),
  }),
])
export const receipt = z.strictObject({ request: record, access: access.nullable() })
export const part = z.strictObject({
  receipt: access,
  content: z.string().min(1),
  filename: z.string().nullable(),
  checked: time,
  expires: time,
})
export type Inspection = z.infer<typeof record>
export type Workspace = z.infer<typeof workspace>
export type Eligible = Extract<Workspace, { eligible: true }>
export type Proof = z.infer<typeof receipt>
export type Action = 'apply' | 'review' | 'view' | 'export' | 'end'
export type Ticket = { action: Action; operation: string }
export const ticket = z.strictObject({
  action: z.enum(['apply', 'review', 'view', 'export', 'end']),
  operation: id,
})

export function verifyProof(proof: Proof, op: string, action?: Action): Proof {
  const r = proof.request
  const actual =
    proof.access?.operation === op
      ? proof.access.action
      : r.application.operation === op
        ? 'apply'
        : r.decision?.operation === op
          ? 'review'
          : r.ended?.operation === op
            ? 'end'
            : undefined
  if (!actual || (action && action !== actual) || (proof.access && proof.access.operation !== op))
    throw new Error('Unrelated evidence receipt')
  return proof
}
