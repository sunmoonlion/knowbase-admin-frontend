import { z } from 'zod'
import { memberRule } from '@/contracts/user-data'
import { source } from '../model/source'
import type { Contract } from './review'

const index = z.number().int().nonnegative()
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const issueCounts = z.record(z.string(), index)
const statistics = z.object({
  total: index,
  new: index,
  same: index,
  corrected: index,
  omitted: index,
  empty: index,
  issues: issueCounts,
})
const decision = z.object({
  kind: z.string().min(1),
  sheet: index,
  operation: z.uuid(),
  revision: index,
  reason: z.string().min(1),
  columns: z.record(z.string(), index),
})
const receipt = statistics
  .extend({
    case: z.uuid(),
    revision: index,
    operation: z.uuid(),
    confirmed: z.boolean(),
    material: z.uuid(),
    version: index,
    policy: z.string().min(1),
    sheet: index,
    kind: z.string().min(1),
    at: z.iso.datetime({ offset: true }),
  })
  .refine((r) => r.confirmed === clear(r))
const review = z
  .object({
    case: z.uuid(),
    revision: index,
    source: source.extend({ material: z.uuid(), version: index, digest }),
    policy: z.string().min(1),
    digest,
    publication: z.string(),
    terms: z.record(z.string(), z.string()),
    rules: z.record(z.string(), memberRule),
    sheets: z.array(z.string()).min(1).max(50),
    sheet: index,
    headers: z.array(z.string()).max(200),
    last: receipt.nullable(),
    mapping: decision.nullable(),
  })
  .refine(
    (r) =>
      r.sheet < r.sheets.length &&
      Object.values(r.rules).every((rule) => rule.publications.includes(r.publication)) &&
      (!r.last
        ? !r.mapping
        : r.last.case === r.case && !r.last.confirmed && r.last.operation === r.mapping?.operation),
  )
const assessment = statistics.extend({
  case: z.uuid(),
  revision: index,
  operation: z.uuid(),
  preview: digest,
  offset: index,
  rows: z
    .array(
      z.object({
        position: index,
        terms: z.record(z.string(), z.string()),
        value: z.string().nullable(),
        unit: z.string(),
        number: z.string().nullable(),
        issues: z.array(z.string()),
        fact: z.uuid().nullable(),
        previous: z.uuid().nullable(),
        previous_row: index.nullable(),
        previous_value: z.string().nullable(),
      }),
    )
    .max(20),
})
export type Comparison = z.infer<typeof statistics>
export type Proposal = z.infer<typeof decision>
export type Result = z.infer<typeof receipt>
export type Preview = z.infer<typeof assessment>
export function clear(s: Comparison) {
  return (
    Object.keys(s.issues).length === 0 && s.total > 0 && s.total === s.new + s.same + s.corrected
  )
}
export const members: Contract<z.infer<typeof review>, Proposal, Preview, Result> = {
  topic: 'member',
  review,
  assessment,
  receipt,
  matches: (d, p, v, offset) =>
    d.operation === p.operation &&
    p.case === v.case &&
    p.revision === v.revision &&
    d.sheet === v.sheet &&
    p.offset === offset &&
    p.rows.length === Math.min(20, p.total - offset) &&
    (!clear(p) || p.rows.every((row) => !row.issues.length)),
  accepts: (p, r, v, d) =>
    r.confirmed === clear(p) &&
    r.material === v.source.material &&
    r.version === v.source.version &&
    r.sheet === d.sheet &&
    r.kind === d.kind &&
    r.policy === v.policy &&
    r.total === p.total,
  decision: (p) => ({ confirm: clear(p) }),
}
