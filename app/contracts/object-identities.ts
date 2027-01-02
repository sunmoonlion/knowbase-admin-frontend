import { z } from 'zod'
import { code, count, date, label } from './object-rules'

const id = z.uuid()
const ref = id.nullable()
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const edition = z.strictObject({ edition: id, version: count.positive() })
const sample = edition.extend({
  material: id,
  channel: label,
  publication: label.nullable(),
  disclosed: z.iso.date().nullable(),
})
const coverage = z.strictObject({
  registered: count,
  examined: count,
  queued: count,
  stopped: count,
})
export const statuses = z.enum([
  'pending',
  'submitted',
  'approved',
  'returned',
  'rejected',
  'withdrawn',
  'linked',
])
const candidate = edition.extend({
  candidate: id,
  revision: count,
  status: statuses,
  entity: code,
  namespace: code,
  reliable: z.boolean(),
  identifier: label,
})
export const board = z.strictObject({
  rule: ref,
  revision: count.positive().nullable(),
  preview: z.strictObject({ digest, editions: sample.array(), more: z.boolean() }).nullable(),
  coverage,
  items: candidate.array(),
  more: z.boolean(),
})
export const precision = z.enum(['year', 'month', 'day', 'instant'])
export const endings = z.enum(['known', 'ongoing', 'unknown'])
const term = z.strictObject({
  label,
  since: date,
  until: date.nullable(),
  precision,
  ending: endings,
})
export const proposal = term
  .extend({ basis: ref })
  .refine(
    (v) =>
      (v.ending === 'known') === (v.until !== null) &&
      (!v.until || Date.parse(v.since) < Date.parse(v.until)),
  )
const authority = term.extend({
  operation: id,
  identity: id,
  edition: id,
  namespace: code,
  identifier: label,
  reliable: z.boolean(),
})
export const verdict = z.enum(['approve', 'reject', 'return'])
const manual = z.enum(['submit', 'withdraw', ...verdict.options])
const revision = z.strictObject({
  operation: id,
  action: z.enum(['link', ...manual.options]),
  revision: count.positive(),
  recorded: date,
  reason: z.string(),
  proposal: ref,
  claim: proposal.nullable(),
  identity: ref,
})
const source = sample.omit({ disclosed: true }).extend({
  arrival: id,
  field: z.string(),
  kind: label,
  evidence: label,
  start: date.nullable(),
  end: date.nullable(),
  original: label,
})
export const comparison = candidate
  .extend({
    rule: id,
    active: z.boolean(),
    zone: label,
    source,
    references: authority.array(),
    history: revision.array(),
    digest,
    own: z.boolean(),
    conflict: z.boolean(),
    matched: ref,
  })
  .refine(
    (v) =>
      v.edition === v.source.edition &&
      v.version === v.source.version &&
      v.history.length === v.revision &&
      v.history.every((entry, index) => entry.revision === v.revision - index),
  )
export const receipt = z
  .strictObject({
    domain: code,
    operation: id,
    rule: id,
    action: z.enum(['scan', ...manual.options]),
    recorded: date,
    coverage: coverage.nullable(),
    candidate: ref,
    identity: ref,
    revision: count.positive().nullable(),
  })
  .refine((v) =>
    v.action === 'scan'
      ? !!v.coverage && !v.candidate && !v.revision
      : !!v.candidate && !!v.revision && !v.coverage,
  )
export type Status = z.infer<typeof statuses>
export type Batch = z.infer<typeof board>
export type Case = z.infer<typeof comparison>
export type Term = z.infer<typeof term>
export type Result = z.infer<typeof receipt>
export type Instruction = { assignment: string; reason: string; digest: string } & (
  | { action: 'scan'; rule: string }
  | ({ candidate: string; expected: number } & (
      | { action: 'submit'; claim: z.infer<typeof proposal> }
      | { action: z.infer<typeof verdict>; proposal: string }
      | { action: 'withdraw' }
    ))
)
