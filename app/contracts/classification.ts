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
const policy = z.object({
  code: z.string(),
  active: z.boolean(),
  required: z.boolean(),
  when: z.object({ field: z.string(), value: z.string() }).nullable(),
  choices: z.array(z.object({ code: z.string(), label: z.string() })),
  disabled: z.array(z.string()),
})
const dimension = policy.extend({
  meaning: z.string(),
  label: z.string(),
  operator: z.enum(['includes', 'equal', 'substring']),
  applies_to: z.literal('research'),
})
const rule = policy.extend({ kind: z.literal('dimension') })
const node = z.discriminatedUnion('kind', [
  rule,
  industry.extend({ kind: z.literal('industry') }),
  specialty.extend({ kind: z.literal('specialty') }),
])
const exampleGroup = z.object({ industry: z.string(), specialty: z.string().nullable() })
const example = z
  .object({
    groups: z.tuple([exampleGroup, exampleGroup]),
    results: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
  })
  .nullable()
const edit = z.object({ base: version, node, place_before: z.string().nullable() })
export const draftSchema = edit.extend({
  operation: z.uuid(),
  draft: z.uuid(),
  version,
  suggestion: z.boolean(),
})
const impact = z.object({
  research: z.number().optional(),
  assigned: z.number().optional(),
  methods: z.int().nonnegative().optional(),
  requests: z.number().optional(),
})
export const referencesSchema = z.object({
  revision: version,
  code: z.string(),
  history: z.array(version),
  impact,
})
export const previewSchema = edit.extend({
  example,
  change: z.uuid(),
  digest,
  previous: z.union([industry, specialty, dimension]).nullable(),
  impact,
})
export const releaseSchema = z.object({
  operation: z.uuid(),
  revision: version,
  change: z.uuid(),
  digest,
  released_at: z.iso.datetime({ offset: true }),
})
export const overviewSchema = z.object({
  example,
  revision: version,
  dimensions: z.array(dimension),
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
export type Policy = z.infer<typeof rule>
export type Dimension = z.infer<typeof dimension>
export type CatalogNode = Exclude<z.infer<typeof node>, Policy>
export type Change = Omit<Edit, 'node'> & { node: CatalogNode | Policy }
export type Draft = z.infer<typeof draftSchema>
export type Edit = {
  node: CatalogNode
  place_before: string | null
  draft?: string
  version: number
}
export type Preview = z.infer<typeof previewSchema>
