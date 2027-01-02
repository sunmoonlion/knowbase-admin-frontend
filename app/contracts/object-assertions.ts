import { z } from 'zod'
import {
  code,
  count,
  date,
  digest,
  id,
  label,
  named,
  position,
  fact,
  citation,
  published,
  profile,
  name,
  connections,
  statement,
  type Statement,
} from './object-view'
import { sample, verdict } from './object-identities'

const actions = z.enum(['submit', ...verdict.options, 'withdraw'])
const stance = z.enum(['supports', 'disputes'])
export const states = z.enum(['active', 'conflict', 'checking', 'inactive', 'updating'])
export const account = profile.extend({
  pending: count,
  names: name.extend({ identity: id, operation: id, arrival: id }).array().min(1),
})
const summary = published.extend({ state: states, adopted: count, pending: count })
export const queue = connections.extend({ items: summary.array() })
const event = z.strictObject({
  operation: id,
  revision: count.positive(),
  recorded: date,
  action: actions,
  reason: z.string().min(1),
})
const support = citation.extend({
  stance,
  action: actions,
  operation: id,
  revision: count.positive(),
  own: z.boolean(),
  history: event.array().min(1),
})
export const detail = summary.extend({
  evidence: support.array().min(1),
  conflicts: id.array(),
  standard: fact.nullable(),
  active: z.boolean(),
  digest,
})
export const receipt = event
  .omit({ reason: true })
  .extend({ domain: code, assertion: id, support: id, adopted: count })
export const preview = z.strictObject({
  assertion: id.nullable(),
  revision: count,
  caption: label,
  subject: named,
  target: named.nullable(),
  exclusive: z.boolean(),
  position,
  conflicts: id.array(),
  digest,
})
const source = sample.extend({
  arrival: id,
  evidence: label,
  issuer: label.nullable(),
  original: label,
  readings: z
    .strictObject({ field: z.enum(['text', 'pages', 'table']), pin: id, number: count.positive() })
    .array(),
})
export const sources = z.strictObject({ items: source.array(), more: z.boolean() })
export const plan = z.strictObject({
  read: id,
  assignment: id,
  statement,
  stance,
  line: count.positive(),
  replaces: id.nullable(),
})

export type Support = z.infer<typeof support>
export type Source = z.infer<typeof source>
export type Plan = z.infer<typeof plan>
export type Preview = z.infer<typeof preview>
export type Detail = z.infer<typeof detail>
export type Receipt = z.infer<typeof receipt>
type Choice = { assertion: string; support: string }
export type Instruction = {
  assignment: string
  expected: number
  digest: string
  reason: string
} & (
  | (Plan & { action: 'submit' })
  | (Choice & { action: z.infer<typeof verdict>; proposal: string; read: string })
  | (Choice & { action: 'withdraw' })
)

export function reuse(v: Detail): Statement {
  const { rule, subject, predicate, target, value, fact, since, until, precision, ending } = v
  return { rule, subject, predicate, target, value, fact, since, until, precision, ending }
}
