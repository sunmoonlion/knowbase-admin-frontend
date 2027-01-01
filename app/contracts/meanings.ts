import { z } from 'zod'

export const choices = {
  source: ['knowbase.document', 'knowbase.account', 'knowlab.slot'],
  kind: ['document_class', 'document_type', 'account', 'slot'],
  application: ['knowbase', 'knowfeed', 'knowlab', 'knowbench'],
  purpose: [
    'document_description',
    'supply_matching',
    'fact_standardization',
    'source_mapping',
    'method_construction',
    'method_execution',
    'data_question',
  ],
  stage: ['contract', 'planned'],
  company_types: ['general', 'bank', 'insurance', 'securities'],
  statement: ['balance', 'income', 'cashflow'],
} as const

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const identifier = z.string().min(1)
const use = z.object({ application: z.enum(choices.application), purpose: z.enum(choices.purpose) })
const definition = z.object({
  source: z.enum(choices.source),
  revision: identifier,
  concept: z.object({
    code: identifier,
    label: identifier,
    kind: z.enum(choices.kind),
    aliases: z.array(identifier),
    attributes: z.record(z.string(), z.union([z.string(), z.array(z.string()), z.null()])),
  }),
  uses: z.array(use.extend({ stage: z.enum(choices.stage) })),
  references: z.array(use.extend({ location: identifier, artifact_digest: digest })),
})
export type Definition = z.infer<typeof definition>

export const directory = z.object({
  editions: z.array(identifier),
  edition: identifier,
  release_id: identifier,
  release_digest: digest,
  index_digest: digest,
  items: z.array(definition),
  previous_cursor: identifier.nullable(),
  next_cursor: identifier.nullable(),
})
