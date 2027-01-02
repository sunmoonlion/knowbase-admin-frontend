import { z } from 'zod'

export const code = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)
export const date = z.iso.datetime({ offset: true })
export const label = z.string().trim().min(1).max(200)
export const count = z.number().int().nonnegative()
const source = z.strictObject({ channel: label, kind: code.max(40) })
export const domain = z.strictObject({
  domain: code,
  assignment: z.uuid(),
  can_edit: z.boolean(),
  can_review: z.boolean(),
  can_publish: z.boolean(),
})
const name = z.strictObject({ code, name: label, meaning: z.uuid().nullable() })
export const formats = z.enum(['text', 'date', 'number', 'boolean', 'fact'])
export const definition = z.strictObject({
  since: date,
  until: date.nullable(),
  zone: label,
  entities: name.array().min(1).max(128),
  identifiers: source
    .extend({
      entity: code,
      namespace: code,
      field: z.string().regex(/^(issuer|subject|dimension\.[a-z][a-z0-9_]{0,47})$/),
      reliable: z.boolean(),
    })
    .array()
    .max(256),
  relations: name.extend({ source: code, target: code, exclusive: z.boolean() }).array().max(128),
  attributes: name.extend({ source: code, value: formats }).array().max(128),
})
export const impact = z.strictObject({
  versions: count,
  identified: count,
  conflicting: count,
  undated: count,
  affected: count,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
})
export const receipt = z.strictObject({
  domain: code,
  operation: z.uuid(),
  revision: count.positive(),
  action: z.enum(['save', 'publish', 'retire']),
  proposal: z.uuid(),
  reason: z.string().min(1).max(500),
  recorded: date,
  rule: definition,
  impact,
})
export const desk = domain.extend({
  revision: count,
  contributed: z.boolean(),
  sources: source.array(),
  references: z
    .strictObject({
      kind: z.enum(['role', 'term']),
      name: label,
      version: z.uuid(),
      revision: count.positive(),
    })
    .array(),
  draft: receipt.nullable(),
  active: receipt.nullable(),
  previous: receipt.nullable(),
})
export type Mandate = z.infer<typeof domain>
export type Desk = z.infer<typeof desk>
export type Rule = z.infer<typeof definition>
export type Receipt = z.infer<typeof receipt>
export type Impact = z.infer<typeof impact>
export type Change = { expected: number; assignment: string } & (
  | { action: 'save'; rule: Rule }
  | { action: 'publish' | 'retire' }
)
export type Command = Change & { digest: string; reason: string }
