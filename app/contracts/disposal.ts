import { z } from 'zod'

export const topics = ['text', 'pages', 'table'] as const
export const purposes = [
  'test',
  'delegation',
  'session',
  'incubation',
  'platform',
  'processing',
] as const
const state = z.enum([
  'recycled',
  'restored',
  'held',
  'clearing',
  'retained',
  'cleared',
  'stopped',
  'reconcile',
  'restricted',
  'review',
  'returned',
  'approved',
])
const at = z.iso.datetime({ offset: true })
const revision = z.int().positive()
const id = z.uuid()
const actions = z.enum(['reading', 'purpose', 'disable', 'release', 'decline'])
const event = z.strictObject({ revision, at, state, action: actions })
export const receipt = event.extend({
  case: id,
  operation: id,
  record: id,
  next_case: id.nullable(),
  versions: z.array(revision),
  value: z.enum(['all', ...topics, ...purposes]).nullable(),
})
export type Receipt = z.infer<typeof receipt>
export const progress = z.strictObject({
  record: id,
  revision,
  state,
  updates: z.array(event).min(1),
})
const edition = z.strictObject({
  version: revision,
  created: at,
  size: z.int().nonnegative(),
  effects: z.array(
    z.enum([
      'display',
      'expert',
      'frozen',
      'market',
      'holding',
      'purchase',
      'use',
      'grant',
      'subscription',
      'processing',
      'organization',
      'knowledge',
      'index',
      'reference',
      'evidence',
      'sharing',
      'supply',
      'restriction',
      'method','trial','unconfirmed',
    ]),
  ),
})
export const review = z.strictObject({
  case: id,
  revision,
  preview: z.string().regex(/^[a-f0-9]{64}$/),
  material: id,
  version: revision,
  versions: z.array(edition).min(1),
  disclosure: z.boolean(),
  reason: z.enum(['rights', 'privacy', 'safety', 'retention']),
  limits: z.array(
    z.strictObject({
      record: id,
      facet: z.enum(['reading', 'purpose', 'disable']),
      value: z.enum(['all', ...topics, ...purposes]),
      versions: z.array(revision).min(1),
    }),
  ),
  record: id.nullable(),
  record_revision: revision.nullable(),
  source: z.enum(['restriction_review', 'restore_review']),
})
export type Review = z.infer<typeof review>
export type Command = {
  revision: number
  preview: string
  reason: string
  action: z.infer<typeof actions>
  value?: string
}
