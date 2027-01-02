import { z } from 'zod'
import { filing } from '@/contracts/contribution-review'
import base from '@/lib/staff-policy.json'
import feed from '@/lib/supply-policy.json'

export const areas = ['governance', 'supply'] as const
export type Area = (typeof areas)[number]
export const policy = { governance: base, supply: feed }
export type View = 'mine' | 'available' | 'supervise'
const identity = z
  .object({
    areas: z.array(z.enum(areas)).max(2),
    actor: z.uuid(),
    name: z.string(),
    csrf: z.string().min(32),
  })
  .strict()
export type Identity = z.infer<typeof identity>
export const parseIdentity = (raw: unknown) => identity.parse(raw)

const date = z.iso.datetime({ offset: true })
const item = z
  .object({
    id: z.uuid(),
    rank: z.number().int(),
    revision: z.number().int().positive(),
    duty: z.string(),
    received_at: date,
    due_at: date.nullable(),
    assigned: z.boolean(),
    label: z.string(),
    kind: z.enum([
      'origin',
      'job',
      'quality',
      'return',
      'members',
      'access',
      'evidence',
      'disposal',
      'contribution',
    ]),
    filing: filing.nullish(),
    action: z.enum(['claim', 'assign', 'detail']),
  })
  .strict()
export const sourceProblem = z.enum(['damaged', 'content', 'format'])
export function problemLabel(problem: z.infer<typeof sourceProblem>, zh: boolean) {
  return {
    damaged: zh ? '文件损坏' : 'Damaged file',
    content: zh ? '内容有误' : 'Incorrect content',
    format: zh ? '格式解析错误' : 'Format error',
  }[problem]
}
const sourceReview = z.strictObject({
  request: z.strictObject({
    sequence: z.number().int().positive(),
    operation: z.uuid(),
    source: z.uuid(),
    handoff: z.uuid(),
    material_id: z.uuid(),
    version_no: z.number().int().positive(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    kind: z.enum(['text', 'pages', 'table']),
    rule: z.string(),
    field: z.string(),
    problem: sourceProblem,
    location: z.string(),
    reason: z.string(),
  }),
  job: z.uuid(),
  attempt: z.uuid(),
  delivery: z.uuid(),
  channel: z.string(),
  document: z.string(),
  started: date,
  finished: date,
})
export type SourceReview = z.infer<typeof sourceReview>
const result = z
  .object({
    app: z.enum(['knowbase', 'knowfeed']),
    policy: z.string(),
    current: z.string().nullable(),
    assigned: z.array(z.string()),
    nonce: z.string().min(32),
    operator: z.uuid(),
    at: date,
    items: z.array(item),
    count: z.number().int().nullable(),
    more: z.boolean(),
    source_id: z.uuid().nullable(),
    source_review: sourceReview.nullable(),
    history: z.array(z.object({ kind: z.string(), revision: z.number(), at: date }).strict()),
    candidates: z.array(z.object({ actor_id: z.uuid(), label: z.string() }).strict()),
    receipt: z.uuid().nullable(),
    revision: z.number().int().nullable(),
  })
  .strict()
export type Result = z.infer<typeof result>
export type Row = z.infer<typeof item> & { area: Area }
export type Cursor = Pick<Row, 'rank' | 'due_at' | 'received_at' | 'id'>
export type Positions = Partial<Record<Area, Cursor>>
export type Status = Partial<Record<Area, Result | null>>

export function parseDesk(area: Area, raw: unknown) {
  const value = result.parse(raw)
  const source = policy[area]
  if (
    value.app !== source.app ||
    (value.source_review !== null &&
      (area !== 'supply' ||
        value.current !== 'knowfeed.collect_ops' ||
        !value.source_id ||
        value.items.length !== 1 ||
        value.items[0].kind !== 'return' ||
        value.items[0].duty !== value.current ||
        !value.items[0].assigned ||
        value.items[0].action !== 'detail')) ||
    value.policy !== source.version ||
    value.assigned.some(
      (job) => !Object.hasOwn(source.roles, job) || base.qualifications.includes(job),
    ) ||
    (value.current !== null && !value.assigned.includes(value.current))
  )
    throw new Error('Staff policy mismatch')
  return value
}
export function isAllowed(area: Area, job: string | null, view: View) {
  return (
    !!job &&
    policy[area].actions.data_queue.includes(job) &&
    job.endsWith('.supervisor') === (view === 'supervise')
  )
}

function compareTime(a: string | null, b: string | null) {
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  const micros = (v: string) => Number((v.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3, 6))
  return Date.parse(a) - Date.parse(b) || micros(a) - micros(b)
}
export function merge(
  pages: Status,
  positions: Positions,
  size: number,
): { visible: Row[]; after: Positions; more: boolean } {
  const rows = areas.flatMap((area) => (pages[area]?.items ?? []).map((r) => ({ ...r, area })))
  rows.sort(
    (a, b) =>
      a.rank - b.rank ||
      compareTime(a.due_at, b.due_at) ||
      compareTime(a.received_at, b.received_at) ||
      (a.filing?.application ?? a.id).localeCompare(b.filing?.application ?? b.id) ||
      a.area.localeCompare(b.area),
  )
  const visible = rows.slice(0, size)
  const after = { ...positions }
  for (const { area, id, due_at, received_at, rank, filing } of visible)
    after[area] = { id: filing?.application ?? id, due_at, received_at, rank }
  return { visible, after, more: rows.length > size || areas.some((a) => pages[a]?.more) }
}
