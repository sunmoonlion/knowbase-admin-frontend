import { z } from 'zod'
import { specialtyVocabulary } from './specialty'

const id = z.uuid()
const number = z.int().nonnegative()
const date = z.iso.date().nullable()
const at = z.iso.datetime({ offset: true })
const digest = z.string().regex(/^[0-9a-f]{64}$/)
export const origins = ['disclosure', 'collected', 'upload', 'output'] as const
export const qualities = ['ready', 'review', 'pending', 'failed', 'missing'] as const
export const options = z.strictObject({
  categories: z.record(z.string(), z.string()),
  types: z.record(z.string(), z.tuple([z.string(), z.string()])),
  catalog: specialtyVocabulary,
})
export type Catalog = z.infer<typeof options>

const entry = z
  .strictObject({
    edition: id,
    version: z.int().positive(),
    material: id,
    public: z.boolean(),
    case: id.nullable(),
    revision: z.int().positive().nullable(),
    name: z.string().nullable(),
    subject: z.string().nullable(),
    doc_type: z.string().nullable(),
    start: date,
    end: date,
    disclosed: date,
    origin: z.enum(origins),
    quality: z.enum(qualities),
    disabled: z.boolean(),
    current: z.boolean(),
  })
  .refine((r) =>
    r.public
      ? r.origin === 'disclosure'
      : Boolean(
          r.case &&
          r.revision &&
          [r.name, r.subject, r.doc_type, r.start, r.end, r.disclosed].every((x) => x === null),
        ),
  )
export type Entry = z.infer<typeof entry>
const entries = z
  .array(entry)
  .refine((rows) => new Set(rows.map((r) => r.edition)).size === rows.length)
export const page = z
  .strictObject({ records: entries, total: number, after: id.nullable() })
  .refine((p) => p.total >= p.records.length && (!p.after || p.after === p.records.at(-1)?.edition))
const paths = z.array(z.string())
export const comparison = z.strictObject({ signature: digest, before: paths, after: paths })
export const receipt = comparison.extend({
  operation: id,
  edition: id,
  revision: z.int().positive(),
  reason: z.string(),
  at,
})
export type Receipt = z.infer<typeof receipt>
export const detail = z
  .strictObject({
    record: entry,
    versions: entries,
    readings: z.array(
      z.strictObject({
        kind: z.enum(['text', 'table', 'pages', 'parse', 'index']),
        pin: id.nullable(),
        number: z.int().positive(),
        rule: z.string(),
        quality: z.enum(qualities),
        facts: number.nullable(),
        raw: number.nullable(),
      }),
    ),
    sources: z.array(
      z.strictObject({
        edition: id,
        digest,
        location: z.string().nullable(),
        size: number,
        media: z.string(),
        received: at,
        references: number,
        grants: number,
        reads: number,
      }),
    ),
    read_access: z.enum(['view', 'receipt', 'none']),
    editable: z.boolean(),
    description_revision: number.nullable(),
    groups: z.record(z.string(), paths),
    paths,
    saved_paths: paths,
    history: z.array(receipt),
  })
  .refine(
    (d) =>
      d.versions.some((r) => r.edition === d.record.edition && r.version === d.record.version) &&
      d.versions.every((r) => r.material === d.record.material && r.public === d.record.public) &&
      d.history.every((r) => r.edition === d.record.edition) &&
      (d.read_access === 'view' ? !d.record.disabled : d.readings.every((r) => r.pin === null)) &&
      (!d.editable ||
        (d.record.current && !d.record.disabled && d.description_revision !== null)) &&
      (d.record.public
        ? d.sources.length === d.versions.length &&
          d.versions.every((v) => d.sources.some((s) => s.edition === v.edition))
        : !d.editable &&
          !d.sources.length &&
          d.read_access === 'none' &&
          d.description_revision === null &&
          !d.history.length &&
          !d.paths.length &&
          !d.saved_paths.length &&
          !Object.keys(d.groups).length),
  )
export type Detail = z.infer<typeof detail>

export const delivery = z.strictObject({
  edition: id,
  operation: id,
  field: z.enum(['original', 'text', 'pages', 'table']),
  pin: id,
  part: number,
  at,
  size: z.int().positive(),
  more: z.boolean(),
  content: z.string().min(1).nullable(),
})
export type PublicRead = Pick<z.infer<typeof delivery>, 'part' | 'pin' | 'field'>
