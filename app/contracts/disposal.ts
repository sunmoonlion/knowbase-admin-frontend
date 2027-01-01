import { z } from 'zod'
import { bases } from './access-review'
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
export const reference = z.string().regex(/^[\p{L}\p{N}_./-]{1,96}$/u)
const note = z.strictObject({
  operation: id,
  action: z.enum(['supplement', 'retain', 'proceed']),
  reason: z.enum(bases),
  reference,
  at,
  next_review: at.nullable(),
})
export type Note = z.infer<typeof note>
const actions = z.enum([
  ...note.shape.action.options,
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
  authority: reference,
})
export type Mandate = z.infer<typeof mandate>
const event = z.strictObject({ revision, at, state, action: actions })
const update = event.extend({
  action: z.union([
    actions,
    z.enum(['settle', 'expired', 'remove', 'restore', 'stop', 'expire', 'clear']),
  ]),
})
export const receipt = event.extend({
  case: id,
  operation: id,
  record: id,
  next_case: id.nullable(),
  mandate: mandate.nullable(),
  note: note.nullable(),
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
  reason: z.enum(bases),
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
  source: z.enum([
    'restriction_review',
    'restore_review',
    'special_review',
    'erasure',
    'retention_review',
  ]),
  retention: z
    .strictObject({
      origin: z.enum(['expire', 'clear']),
      due: at.nullable(),
      next_review: at,
      can_proceed: z.boolean(),
      plans: z.array(plan).min(1),
      notes: z.array(note),
    })
    .nullable(),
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
  | { action: 'supplement' | 'proceed'; reference: string }
  | { action: 'retain'; reference: string; next_review: string }
)
