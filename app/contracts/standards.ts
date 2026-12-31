import { z } from 'zod'

const id = z.uuid()
const optional = z.string().nullable()
const account = z.object({
  code: z.string(),
  name: z.string(),
  unit: z.string(),
  revision: z.number(),
})
const raw = z.object({
  id,
  number: z.number(),
  label: z.string(),
  value: optional,
  unit: optional,
  currency: z.string(),
  unit_verified: z.boolean(),
  unit_source: optional,
  mapping_issue: optional,
  period_end: optional,
  duration: optional,
  consolidation: optional,
  page: z.number().nullable(),
  row_no: z.number().nullable(),
  sheet: optional,
  cell: optional,
  statement_label: optional,
  label_parts: z.array(z.tuple([z.number(), z.number(), z.string()])),
})
const field = z.object({
  material: id,
  name: z.string(),
  version: z.number(),
  edition: z.number(),
  table_digest: z.string(),
  mapping: optional,
  raw,
  results: z.array(
    z.object({
      id,
      label: z.string(),
      code: z.string(),
      unit: optional,
      value: z.string(),
      currency: z.string(),
      rule: z.string(),
      chart: z.number(),
      rows: z.array(z.number()),
    }),
  ),
})
export const fields = z.object({ rows: z.array(field), more: z.boolean() })
export const comparison = z.object({
  field,
  subject: optional,
  document: optional,
  disclosed: optional,
  original_digest: z.string(),
  processor: z.string(),
  proposal: account.nullable(),
  other_sources: z.array(field),
  more: z.boolean(),
  operands: z.array(raw),
})
const operand = z.object({ label: z.string(), unit: z.string() })
const mapping = z.object({
  account_revision: z.string(),
  account_digest: z.string(),
  document: z.string(),
  subject: optional,
  statement: z.string(),
  scope: z.literal('consolidated'),
  start: z.string(),
  until: optional,
  except_on: z.array(z.string()),
  inputs: z.array(operand).min(1),
  target: z.string(),
  formula: z.enum(['copy', 'sum', 'difference']),
  precision: z.number(),
  reason: z.string(),
})
const record = {
  operation: id,
  draft: id,
  version: z.number().int().positive(),
  digest: z.string(),
}
export const draft = z.object({
  ...record,
  kind: z.literal('draft'),
  base: z.string(),
  row: id,
  table_digest: z.string(),
  rule: mapping,
})
export const examples = ['normal', 'negative', 'zero', 'missing', 'boundary'] as const
const check = z.object({
  values: z.array(optional),
  rows: z.array(z.number()),
  old: optional,
  old_issue: optional,
  new: optional,
  issue: optional,
  expected: optional,
  passed: z.boolean(),
})
const checks = z.record(z.enum([...examples, 'history']), check)
export const trial = z.object({
  ...record,
  row: id,
  kind: z.literal('trial'),
  checks,
  passed: z.boolean(),
})
const reference = {
  ...record,
  base: z.string(),
  trial: id,
  scope: z.string().regex(/^[a-f0-9]{64}$/),
  total: z.number().int().positive(),
}
const review = z.object({
  ...reference,
  kind: z.literal('review'),
  row: id,
  accept: z.boolean(),
  reason: z.string(),
})
export const impact = z
  .object({
    ...reference,
    review: review.nullable(),
    can_review: z.boolean(),
    can_publish: z.boolean(),
    clearance: z.enum(['eligible', 'ineligible', 'unavailable', 'unverified', 'read_only']),
    items: z.array(
      z.object({
        material: id,
        name: z.string(),
        subject: z.string(),
        reading: z.literal('table'),
        version: z.number().int().positive(),
        edition: z.number().int().positive(),
        original_digest: z.string(),
        table_digest: z.string(),
        disclosed: optional,
        periods: z.array(z.string()),
      }),
    ),
  })
  .omit({ operation: true })
export const receipt = z.discriminatedUnion('kind', [draft, trial, review])
export type Impact = z.infer<typeof impact>
export type Review = z.infer<typeof review>
const revision = z.object({ current: draft, trial: trial.nullable() })
export const choices = z.object({
  base: z.string(),
  account_revision: z.string(),
  account_digest: z.string(),
  targets: z.array(account),
  can_draft: z.boolean(),
  revision: revision.nullable(),
  inputs: z.array(operand),
})
export const rules = z.object({
  base: z.string(),
  can_draft: z.boolean(),
  active: z.record(z.string(), z.record(z.string(), account)),
  drafts: z.array(draft),
  more: z.boolean(),
})
export type Comparison = z.infer<typeof comparison>
export type SourceField = z.infer<typeof field>
export type Choices = z.infer<typeof choices>
export type Mapping = z.infer<typeof mapping>
export type Draft = z.infer<typeof draft>
export type Trial = z.infer<typeof trial>
export type Result = z.infer<typeof receipt>
export type Observation = z.infer<typeof raw>
export type ReceiptBody =
  | { kind: 'review'; data: Omit<Review, 'operation' | 'kind' | 'row' | 'total'> }
  | {
      kind: 'draft'
      data: Pick<Draft, 'base' | 'row' | 'table_digest' | 'rule' | 'version'> & {
        draft: string | null
      }
    }
  | {
      kind: 'trial'
      data: Pick<Draft, 'draft' | 'version' | 'digest'> & {
        history: string | null
        samples: Record<string, { values: (string | null)[]; expected: string | null }>
      }
    }
