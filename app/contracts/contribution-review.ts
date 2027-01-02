import { z } from 'zod'
import { number, stamp, opinion, digest, snapshot } from './contribution-copy'

export const filing = z.strictObject({
  application: z.uuid(),
  title: z.string(),
  signature: z.string().nullable(),
  media: z.string().nullable(),
})
export const reviewCopy = snapshot
  .extend({
    case: z.uuid(),
    submission: number,
    received: stamp,
    duplicates: z.int().nonnegative(),
  })
  .refine((v) => !v.disclosure.attachment || v.disclosure.attachment.sha256 === v.sha256)
export const reviewed = opinion.extend({
  case: z.uuid(),
  application: z.uuid(),
  submission: number,
  operation: z.uuid(),
  at: stamp,
  digest,
})
export const closed = z.enum(['correction', 'approved', 'rejected', 'withdrawn'])
export const archive = z.strictObject({
  items: z.array(
    filing.extend({
      at: stamp,
      received: stamp,
      version: number,
      operation: z.uuid().nullable(),
      event: z.uuid().nullable(),
    }),
  ),
  after: z.uuid().nullable(),
})
export type Review = z.infer<typeof reviewCopy>
export type Result = z.infer<typeof reviewed>
export type State = z.infer<typeof closed>
