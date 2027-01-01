import { z } from 'zod'
import { definition, digest, identifier, origin } from './meanings'

export const kinds = ['role', 'dimension', 'term', 'mapping'] as const
export const actions = [
  'save',
  'submit',
  'return',
  'approve',
  'cancel',
  'publish',
  'retire',
  'block',
] as const
export const relations = [
  'related',
  'equivalent',
  'specializes',
  'conditional',
  'conversion',
  'blocked',
] as const
export const needs = ['required', 'conditional', 'irrelevant'] as const
export const comparisons = ['exact', 'set', 'period'] as const
const key = z.uuid()
const count = z.number().int().nonnegative()
const anchor = z.object({ batch: key, code: identifier })
const source = anchor.extend({ concept: definition.shape.concept, context: digest, digest })
const predicate = z.object({ axis: key, value: identifier })
const industry = identifier.nullable()
const common = z.object({
  name: identifier,
  description: identifier,
  applies: identifier,
  excludes: identifier,
  positive: identifier,
  negative: identifier,
  basis: identifier,
  since: z.string().nullable(),
  until: z.string().nullable(),
  classification: z.object({
    revision: count,
    industry,
    service_industries: z.array(identifier),
    specialties: z.array(identifier),
  }),
  aliases: z.array(
    z.object({ name: identifier, language: identifier, context: identifier, industry }),
  ),
})
const document = z.discriminatedUnion('kind', [
  common.extend({ kind: z.literal('role') }),
  common.extend({
    kind: z.literal('dimension'),
    domain: identifier,
    values: z.array(identifier),
    comparison: z.enum(comparisons),
    identity: z.boolean(),
  }),
  common.extend({
    kind: z.literal('term'),
    roles: z.array(key),
    dimensions: z.array(
      z.object({ version: key, need: z.enum(needs), when: predicate.nullable() }),
    ),
  }),
  common.extend({
    kind: z.literal('mapping'),
    start: key,
    target: key,
    relation: z.enum(relations),
    conditions: z.array(predicate),
    conversion: identifier.nullable(),
  }),
])
const summary = anchor.extend({
  context: digest,
  operation: key,
  term: key,
  revision: count,
  version: key,
  name: identifier,
  kind: z.enum(kinds),
  action: z.enum(actions),
  created_at: identifier,
  digest,
})
const snapshot = summary.extend({ document })
const fieldUse = z.object({
  version: key,
  drafts: count,
  facts: count,
  pending: count,
  sent: count,
})
export const preview = z.object({
  usage: fieldUse.nullable(),
  usage_digest: digest.nullable(),
  current: key.nullable(),
  clearance: digest.nullable(),
  checked: identifier.nullable(),
  dependencies: z.array(summary),
  similar: z.array(summary),
  affected: z.array(summary),
  references: z.array(identifier),
  sequence: count,
  issues: z.array(z.enum(['conflict', 'review'])),
  digest,
})
export const receipt = snapshot.extend({
  base: key.nullable(),
  actor: identifier,
  reason: identifier.nullable(),
  impact: preview,
  sequence: count.nullable(),
  manifest: digest.nullable(),
})
const node = z.object({ code: identifier, label: identifier, industry })
export const desk = z.object({
  origins: z.array(origin),
  grants: z.record(
    digest,
    z.object({ draft: z.boolean(), review: z.boolean(), publish: z.boolean() }),
  ),
  sources: z.array(source),
  records: z.array(summary),
  more: z.boolean(),
  options: z.array(snapshot),
  current: receipt.nullable(),
  history: z.array(summary),
  actions: z.array(z.enum(actions)),
  classification: count,
  industries: z.array(node),
  specialties: z.array(node),
  states: z.array(
    z.object({
      document,
      usage: fieldUse.nullable(),
      version: key,
      revision: count,
      operation: key,
      sequence: count,
      digest,
      status: z.enum(['available', 'superseded', 'dependency', 'retire', 'block']),
    }),
  ),
})
export type Kind = (typeof kinds)[number]
export type Action = (typeof actions)[number]
export type Source = z.infer<typeof source>
export type Document = z.infer<typeof document>
export type Summary = z.infer<typeof summary>
export type Receipt = z.infer<typeof receipt>
export type Desk = z.infer<typeof desk>
export type Impact = z.infer<typeof preview>
export type Change = z.infer<typeof anchor> & { base: string | null } & (
    | { action: 'save'; document: Document }
    | { action: Exclude<Action, 'save'>; reason: string }
  )
export type Command = { change: Change; preview: string }
