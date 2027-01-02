import { z } from 'zod'
import { code, date, label, count, id, digest, edition, interval } from './object-view'

const ref = id.nullable()
export const sample = edition.extend({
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
const term = interval.extend({ label })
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
export const states = z.enum(['active', 'conflict', 'checking', 'inactive', 'updating'])
const affected = interval.extend({
  zone: label,
  assertion: id,
  revision: count.positive(),
  subject: id,
  target: ref,
  caption: label,
  predicate: code,
  basis: count,
  pending: count,
  state: states,
})
const impact = z.strictObject({
  kind: z.enum(['correct', 'attach']),
  current: authority,
  names: authority.array(),
  links: affected.array(),
  references: id.array(),
  digest,
})
const revision = z.strictObject({
  impact: digest.optional(),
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
    impact: impact.optional(),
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
      (v.status !== 'approved' || v.impact?.kind === 'correct') &&
      (!v.impact ||
        ((v.impact.kind === 'attach'
          ? ['pending', 'returned', 'linked', 'submitted'].includes(v.status) &&
            (v.status !== 'submitted' || v.history[0]?.claim?.basis === v.impact.current.operation)
          : v.impact.current.edition === v.edition &&
            v.impact.current.namespace === v.namespace &&
            v.impact.current.identifier === v.identifier &&
            v.references.some(
              (a) =>
                a.operation === v.impact?.current.operation &&
                a.identity === v.impact.current.identity,
            )) &&
          v.impact.names.every((a) => a.identity === v.impact?.current.identity) &&
          v.impact.links.every(
            (l) =>
              l.subject === v.impact?.current.identity || l.target === v.impact?.current.identity,
          ))) &&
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
      | { action: 'submit'; claim: z.infer<typeof proposal>; impact?: string }
      | { action: z.infer<typeof verdict>; proposal: string }
      | { action: 'withdraw' }
    ))
)
