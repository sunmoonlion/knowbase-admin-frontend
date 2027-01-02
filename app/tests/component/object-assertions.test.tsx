import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, afterEach, vi } from 'vitest'
import { ObjectDesk } from '@/features/objects'
import type { Detail } from '@/contracts/object-assertions'

const uuid = () => crypto.randomUUID()
const staff = { zh: true, actor: uuid(), csrfToken: 'x'.repeat(32) }
const root = '/api/admin/v1/user-data/objects'
const domain = 'transport'
const grant = { assignment: uuid(), domain, can_edit: true, can_review: true, can_publish: true }
const base = root + '/' + domain
const recorded = '2026-06-30T16:00:00Z'
const rule = uuid(),
  assertion = uuid(),
  digest = 'a'.repeat(64)
const subject = uuid(),
  target = uuid(),
  support = uuid(),
  proposal = uuid()
const kinds = [
  { code: 'carrier', name: '承运商', meaning: null },
  { code: 'route', name: '线路', meaning: null },
]
const rules = {
  ...grant,
  revision: 2,
  contributed: false,
  sources: [],
  references: [],
  previous: null,
  draft: null,
  active: {
    operation: rule,
    domain,
    revision: 2,
    recorded,
    proposal: uuid(),
    reason: '核对时区',
    action: 'publish',
    impact: { versions: 2, identified: 2, conflicting: 0, undated: 0, affected: 0, digest },
    rule: {
      since: recorded,
      until: null,
      zone: 'Asia/Shanghai',
      entities: kinds,
      identifiers: [],
      relations: [
        {
          code: 'serves',
          name: '运营线路',
          source: 'carrier',
          target: 'route',
          meaning: null,
          exclusive: false,
        },
      ],
      attributes: [
        { code: 'serves', name: '提供服务', source: 'carrier', value: 'boolean', meaning: null },
      ],
    },
  },
}
const common = { namespace: 'permit', updated: recorded, revision: digest, relations: 0 }
const carrier = {
  ...common,
  entity: 'carrier',
  identity: subject,
  identifier: 'A07',
  label: '东湖',
}
const route = { ...common, entity: 'route', identity: target, identifier: 'R16', label: '公交一线' }
const source = {
  edition: uuid(),
  version: 3,
  material: uuid(),
  channel: 'roads',
  evidence: '运营公告',
  arrival: uuid(),
  issuer: '客运站',
  publication: '增开线路',
  original: 'V3',
  readings: [],
  disclosed: '2026-07-01',
}
const position = {
  arrival: source.arrival,
  edition: source.edition,
  field: 'original' as const,
  pin: source.edition,
  line: 2,
  part: 0,
  digest,
}
const row = {
  since: recorded,
  until: null,
  precision: 'day' as const,
  ending: 'ongoing' as const,
  zone: 'Asia/Shanghai',
  rule,
  subject,
  target,
  value: null,
  fact: null,
  predicate: 'serves',
  caption: '运营线路',
  target_name: { label: route.label, namespace: route.namespace, identifier: route.identifier },
  subject_name: {
    label: carrier.label,
    namespace: carrier.namespace,
    identifier: carrier.identifier,
  },
  assertion,
  revision: 1,
  adopted: 0,
  basis: 0,
  pending: 1,
  state: 'checking' as const,
  updated: recorded,
}
const detail: Detail = {
  ...row,
  digest,
  active: true,
  conflicts: [],
  standard: null,
  evidence: [
    {
      ...position,
      version: 3,
      material: source.material,
      channel: source.channel,
      evidence: source.evidence,
      id: support,
      recorded,
      stance: 'supports',
      action: 'submit',
      revision: 1,
      operation: proposal,
      own: false,
      history: [
        { operation: proposal, recorded, revision: 1, action: 'submit', reason: '核对线路' },
      ],
    },
  ],
}
const result = (data: unknown) => Response.json(data)
function setup(mode: 'normal' | 'lost' | 'stale' | 'self') {
  const log = {
    ops: [] as string[],
    reads: [] as string[],
    writes: [] as Record<string, unknown>[],
    lookups: 0,
    lost: false,
  }
  const response = (action: string, operation: string) => ({
    operation,
    domain,
    action,
    assertion,
    revision: action === 'submit' ? 1 : 2,
    support,
    recorded,
    adopted: 0,
  })
  const item =
    mode === 'self' ? { ...detail, evidence: [{ ...detail.evidence[0], own: true }] } : detail
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return result([grant])
    if (url === base + '/rules') return result(rules)
    if (url === root + '/assertion-receipts/' + log.ops[0] && log.lost) {
      log.lookups++
      return result(response('approve', log.ops[0]))
    }
    if (log.lookups) return Response.json({ code: 'offline' }, { status: 503 })
    if (url.startsWith(base + '/sources?')) return result({ items: [source], more: false })
    if (url.startsWith(base + '/records?'))
      return result({ items: [url.includes('carrier') ? carrier : route], next_cursor: null })
    if (url === base + '/assertions/' + assertion) return result(item)
    if (url === base + '/assertions' && init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      log.ops.push(body.operation)
      log.writes.push(body)
      if (mode === 'lost') {
        log.lost = true
        throw Error('lost')
      }
      if (mode === 'stale') return Response.json({ code: 'forbidden' }, { status: 403 })
      return result(response(body.action, body.operation))
    }
    if (url === base + '/assertions/preview') {
      const body = JSON.parse(String(init.body))
      expect(body.line).toBe(2)
      return result({
        revision: 0,
        assertion: null,
        subject: row.subject_name,
        target: row.target_name,
        caption: '运营线路',
        exclusive: false,
        position,
        conflicts: [],
        digest,
      })
    }
    if (url.startsWith(base + '/assertions')) return result({ items: [row], next_cursor: null })
    if (url === base + '/sources/' + source.edition + '/read') {
      const { operation, pin, field, part } = JSON.parse(String(init.body))
      log.reads.push(operation)
      return result({
        operation,
        pin,
        field,
        part,
        at: recorded,
        edition: source.edition,
        size: 46,
        more: false,
        content: '线路通告\n东湖运营公交一线',
      })
    }
    return Response.json({}, { status: 404 })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ObjectDesk staff={staff} />
    </QueryClientProvider>,
  )
  return log
}
const click = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }))
async function decide() {
  await click('关系与属性审核')
  await click(/东湖.*运营线路/)
  await click('对照原文复核')
  expect(screen.queryByLabelText('复核结论')).toBeNull()
  await click('查看原件 · 1')
  expect(await screen.findByLabelText(/东湖运营公交一线/)).toBeChecked()
  fireEvent.change(screen.getByLabelText('复核结论'), { target: { value: 'approve' } })
  confirm()
  await click('确认复核')
}
function confirm() {
  fireEvent.change(screen.getByLabelText('办理理由'), { target: { value: '核实运营通知' } })
  fireEvent.click(screen.getByLabelText('已核对本项依据、有效期和影响'))
}
afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

it('复核中断只查原号，最新状态失联仍保留本人的回执', async () => {
  const log = setup('lost')
  await decide()
  await click('按原号查回')
  expect(await screen.findByText(/已查到回执，暂时无法取得最新修订/)).toBeVisible()
  expect(screen.getByText(new RegExp(log.ops[0]))).toBeVisible()
  expect([log.lookups, log.writes.length, log.reads.length]).toEqual([1, 1, 1])
  expect(log.writes[0]).toMatchObject({
    read: log.reads[0],
    action: 'approve',
    expected: 1,
    proposal,
    support,
    assertion,
    digest,
  })
})
it('本人不能复核自己的提案', async () => {
  setup('self')
  await click('关系与属性审核')
  await click(/东湖.*运营线路/)
  expect(await screen.findByText('请由其他获准人员独立复核。')).toBeVisible()
  expect(screen.queryByText('对照原文复核')).toBeNull()
})
it('交回时撤岗不保留原行', async () => {
  const log = setup('stale')
  await decide()
  expect(await screen.findByText('当前分派或证据已不可用。')).toBeVisible()
  expect(screen.queryByText('东湖运营公交一线')).toBeNull()
  expect(log.ops).toHaveLength(1)
})
it('运输领域同一代码的关系和属性可区分，按选定原文行预览再送审', async () => {
  const log = setup('normal')
  await click('关系与属性审核')
  await click('提出关系或属性')
  await click(/客运站.*增开线路/)
  await click('查看原件 · 1')
  fireEvent.click(await screen.findByLabelText(/东湖运营公交一线/))
  const choice = await screen.findByLabelText('关系或属性')
  const link = screen.getByRole('option', { name: /运营线路/ })
  const flag = screen.getByRole('option', { name: /提供服务/ })
  expect(link.getAttribute('value')).not.toBe(flag.getAttribute('value'))
  fireEvent.change(choice, { target: { value: link.getAttribute('value') } })
  await screen.findByRole('option', { name: /东湖.*A07/ })
  await screen.findByRole('option', { name: /公交一线.*R16/ })
  fireEvent.change(screen.getByLabelText('主体'), { target: { value: subject } })
  fireEvent.change(screen.getByLabelText('目标'), { target: { value: target } })
  fireEvent.change(screen.getByLabelText('结束条件'), { target: { value: 'ongoing' } })
  fireEvent.change(screen.getByLabelText('开始时间（含时区）'), { target: { value: recorded } })
  fireEvent.change(screen.getByLabelText('证据方向'), { target: { value: 'supports' } })
  await click('预览提案')
  await screen.findByText('核对本次提案')
  expect(log.ops).toHaveLength(0)
  confirm()
  await click('确认送审')
  await waitFor(() => expect(log.ops).toHaveLength(1))
  expect(log.writes[0]).toMatchObject({
    read: log.reads[0],
    action: 'submit',
    line: 2,
    stance: 'supports',
    statement: { rule, subject, predicate: 'serves', target, value: null },
  })
  expect(await screen.findByText(new RegExp(log.ops[0]))).toBeVisible()
})

it('反馈在原分派内处理，查回受理回执后列表失败不再提交', async () => {
  const key = uuid()
  const head = {
    feedback: key,
    assertion,
    domain,
    reported: 2,
    revision: 1,
    action: 'report',
    updated: recorded,
  }
  const thread = {
    ...head,
    changed: true,
    at: null,
    support,
    current: null,
    citation: null,
    digest,
    history: [
      { revision: 1, action: 'report', recorded, message: '请核许可', observed: 2, notice: null },
    ],
  }
  const writes: Record<string, unknown>[] = []
  let lookups = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return result([grant])
    if (url === base + '/rules') return result(rules)
    if (writes[0] && url === root + '/feedback-receipts/' + writes[0].operation) {
      lookups++
      return result({
        feedback: key,
        domain,
        revision: 2,
        action: 'accept',
        operation: writes[0].operation,
        recorded,
      })
    }
    if (lookups) return Response.json({ code: 'offline' }, { status: 503 })
    if (url === base + '/feedback/' + key) {
      if (init?.method !== 'POST') return result(thread)
      writes.push(JSON.parse(String(init.body)))
      throw new Error('offline')
    }
    if (url.startsWith(base + '/feedback')) return result({ items: [head], next_cursor: null })
    return Response.json({}, { status: 404 })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ObjectDesk staff={staff} />
    </QueryClientProvider>,
  )
  await click('问题反馈')
  await click(new RegExp(key.slice(0, 8)))
  expect(await screen.findByText('请核许可')).toBeVisible()
  expect(screen.getByText(/原公开关系当前不可用/)).toBeVisible()
  fireEvent.change(screen.getByLabelText('答复说明'), { target: { value: '已受理' } })
  fireEvent.click(screen.getByLabelText('已核对答复及接收人范围'))
  await click('确认受理')
  await click('按原号查反馈')
  expect(await screen.findByText(/反馈回执已确认/)).toBeVisible()
  expect(screen.getByText(new RegExp(String(writes[0].operation)))).toBeVisible()
  expect(writes).toEqual([
    {
      operation: expect.any(String),
      assignment: grant.assignment,
      action: 'accept',
      message: '已受理',
      disclose: true,
      digest,
      expected: 1,
    },
  ])
  expect(lookups).toBe(1)
})

it('换领域后按本人操作号打开原领域的反馈，重核分派，不把当前领域带入旧单', async () => {
  const operation = uuid(),
    feedback = uuid()
  const areas = [grant, { ...grant, assignment: uuid(), domain: 'harbor' }]
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init?.method === 'POST') throw Error('unexpected write')
    if (url === root) return result(areas)
    if (url === base + '/rules') return result(rules)
    if (url === base + '/feedback') return result({ items: [], next_cursor: null })
    if (url === root + '/feedback-receipts/' + operation)
      return result({
        operation,
        feedback,
        domain: 'harbor',
        revision: 2,
        recorded,
        action: 'accept',
      })
    calls.push(url)
    return Response.json({ code: 'unavailable' }, { status: 503 })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ObjectDesk staff={staff} />
    </QueryClientProvider>,
  )
  await click('问题反馈')
  fireEvent.click(screen.getByText('查本人反馈办理回执'))
  fireEvent.change(screen.getByLabelText('反馈操作号'), { target: { value: operation } })
  await click('查反馈回执')
  await click(new RegExp('查看反馈.*' + feedback))
  await waitFor(() => expect(calls).toEqual([root + '/harbor/feedback/' + feedback]))
  expect(screen.getByLabelText('对象领域')).toHaveValue('harbor')
  expect(screen.getByText(new RegExp(operation))).toBeVisible()
})
