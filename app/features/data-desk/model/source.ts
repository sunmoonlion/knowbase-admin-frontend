import { z } from 'zod'
export const source = z.object({
  delivery: z.uuid(),
  channel: z.string(),
  document: z.string(),
  evidence: z.string().nullable(),
  name: z.string(),
  digest: z.string(),
  received: z.iso.datetime({ offset: true }),
  fields: z.record(z.string(), z.string().nullable()),
  material: z.uuid().nullable(),
  version: z.number().nullable(),
  facts: z.number(),
  references: z.number(),
  reads: z.number(),
})
export type Source = z.infer<typeof source>
