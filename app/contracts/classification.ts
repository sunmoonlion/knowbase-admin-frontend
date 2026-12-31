import { z } from 'zod'

const version = z.number().int().positive()
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const mapping = z.object({
  provider: z.string(),
  catalog: z.string(),
  revision: z.string(),
  external_code: z.string().nullable(),
  name: z.string(),
  basis: z.string(),
  scope: z.enum(['original', 'exact', 'partial', 'broader']),
})
export const option = z.object({
  code: z.string().min(1),
  label: z.string(),
  parent: z.string().nullable(),
  active: z.boolean(),
})
const item = option.extend({ meaning: z.string(), boundary: z.string() })
const industry = item.extend({ mappings: z.array(mapping) })
const specialty = item.extend({ industry: z.string() })
const node = z.discriminatedUnion('kind', [
  industry.extend({ kind: z.literal('industry') }),
  specialty.extend({ kind: z.literal('specialty') }),
])
const edit = z.object({ base: version, node, place_before: z.string().nullable() })
export const draftSchema = edit.extend({
  operation: z.uuid(),
  draft: z.uuid(),
  version,
  suggestion: z.boolean(),
})
export const previewSchema = edit.extend({
  change: z.uuid(),
  digest,
  previous: z.union([industry, specialty]).nullable(),
  impact: z.object({
    research: z.number().optional(),
    assigned: z.number().optional(),
    requests: z.number().optional(),
  }),
})
export const releaseSchema = z.object({
  operation: z.uuid(),
  revision: version,
  change: z.uuid(),
  digest,
  released_at: z.iso.datetime({ offset: true }),
})
export const overviewSchema = z.object({
  revision: version,
  definition: z.object({ industries: z.array(industry), specialties: z.array(specialty) }),
  rights: z.array(z.object({ industry: z.string(), edit: z.boolean(), publish: z.boolean() })),
  drafts: z.array(draftSchema.extend({ mine: z.boolean() })),
  unconfirmed: z.number().nullable(),
  sync: z.array(
    z.object({
      app: z.string(),
      applied: version.nullable(),
      indexed: version.nullable(),
      checked_at: z.string().nullable(),
      issue: z.string().nullable(),
    }),
  ),
})
export type Mapping = z.infer<typeof mapping>
export type Overview = z.infer<typeof overviewSchema>
export type CatalogNode = z.infer<typeof node>
export type Draft = z.infer<typeof draftSchema>
export type Edit = {
  node: CatalogNode
  place_before: string | null
  draft?: string
  version: number
}
export type Preview = z.infer<typeof previewSchema>
