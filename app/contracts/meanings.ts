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

export const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const identifier = z.string().min(1)
const use = z.object({ application: z.enum(choices.application), purpose: z.enum(choices.purpose) })
export const definition = z.object({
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

const scope = z.enum(['public', 'organization', 'personal'])
export const origin = z.object({
  source: z.enum(choices.source),
  revision: identifier,
  purpose: z.enum(choices.purpose),
  scope,
  title: z.string().nullable(),
  valid_until: z.string().nullable(),
  material: digest,
  release_id: identifier,
  edition: identifier,
  permission: digest,
  context: digest,
})
const check = z.object({
  code: identifier,
  replaces: identifier.nullable(),
  label: z.string().nullable(),
  digest: digest.nullable(),
  received: digest.nullable(),
  status: z.enum(['eligible', 'conflict', 'duplicate', 'missing', 'linked']),
  original: z.uuid().nullable(),
  similar: z.array(identifier),
  aliases: z.array(identifier),
})
export const importPreview = z.object({
  origin,
  prior: z.uuid().nullable(),
  evidence: digest,
  digest,
  rows: z.array(check),
})
export const importReceipt = z.object({
  operation: z.uuid(),
  previous: z.uuid().nullable(),
  preview: importPreview,
})
export const importDesk = z.object({
  operation: z.uuid().nullable(),
  resolved: z.record(identifier, z.uuid()),
  sources: z.array(origin),
  recent: z.array(
    origin
      .pick({ source: true, revision: true, purpose: true, context: true })
      .extend({ operation: z.uuid(), created_at: identifier }),
  ),
})
export type ImportReceipt = z.infer<typeof importReceipt>
export type ConfirmImport = { selection: ImportSelection; preview: string }
export type Origin = z.infer<typeof origin>
export type Checked = z.infer<typeof importPreview>
export type ImportSelection = {
  permission: string
  previous?: string
  lines?: { code: string; digest?: string; replaces?: string }[]
}
