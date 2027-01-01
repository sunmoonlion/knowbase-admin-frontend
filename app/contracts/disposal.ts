import { z } from 'zod'
import { state, steps, plan, versions } from './disposal-evidence'

export const topics = ['text', 'pages', 'table'] as const
export const purposes = [
  'test',
  'delegation',
  'session',
  'incubation',
  'platform',
  'processing',
] as const
const at = z.iso.datetime({ offset: true })
const revision = z.int().positive()
const id = z.uuid()
const actions = z.enum([
  'reading',
  'purpose',
  'disable',
  'release',
  'decline',
  'request_special',
  'approve',
  'return_special',
  'execute',
  'resume',
])
const effect = z.enum(['erase', 'release'])
export type Effect = z.infer<typeof effect>
const mandate = z.strictObject({
  operation: id,
  until: at,
  effect,
  authority: z.string().min(1).max(96),
})
export type Mandate = z.infer<typeof mandate>
const event = z.strictObject({ revision, at, state, action: actions })
const update = event.extend({ action: z.union([actions, z.enum(['settle', 'expired'])]) })
export const receipt = event.extend({
  case: id,
  operation: id,
  record: id,
  next_case: id.nullable(),
  mandate: mandate.nullable(),
  versions: z.array(revision),
  value: z.enum(['all', ...topics, ...purposes]).nullable(),
})
export type Receipt = z.infer<typeof receipt>
export const progress = z.strictObject({
  record: id,
  revision,
  state,
  updates: z.array(update).min(1),
  steps,
})
export const review = z.strictObject({
  case: id,
  revision,
  preview: z.string().regex(/^[a-f0-9]{64}$/),
  material: id,
  version: revision,
  versions: versions.min(1),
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
  source: z.enum(['restriction_review', 'restore_review', 'special_review', 'erasure']),
  special: z
    .strictObject({
      plan,
      application: mandate.nullable(),
      approval: mandate.nullable(),
      changed: z.boolean(),
      remaining: steps,
    })
    .nullable(),
})
export type Review = z.infer<typeof review>
export type Command = {
  revision: number
  preview: string
  reason: string
  value?: string
} & (
  | { action: 'reading' | 'purpose' | 'disable' | 'release' | 'decline' }
  | { action: 'request_special'; authority: string; until: string; effect: Effect }
  | { action: 'approve'; application: string; until: string; effect: Effect }
  | { action: 'execute' | 'resume'; approval: string }
  | { action: 'return_special' }
)
