import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NextIntlClientProvider } from 'next-intl'
import messages from '@/messages/zh-CN.json'
import { DataDesk } from '@/features/data-desk/ui/data-desk'
import { QualityPanel } from '@/features/data-desk/ui/quality-panel'
import { useDesk } from '@/features/data-desk/api/use-desk'
import { policy, type Identity } from '@/features/data-desk/model/desk'

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }))

const id = crypto.randomUUID(),
  actor = crypto.randomUUID(),
  operation = crypto.randomUUID()
const csrf = 'a'.repeat(32)
const login: Identity = { actor, csrf, name: 'examiner', areas: ['governance'] }
const role = 'knowbase.intake'
const state = {
  app: 'knowbase',
  policy: policy.governance.version,
  assigned: [role],
  current: role,
  operator: actor,
  nonce: csrf,
  at: '2026-12-31T04:00:00Z',
  items: [],
  count: 0,
  more: false,
  source_id: null,
  source_review: null,
  history: [],
  candidates: [],
  receipt: null,
  revision: null,
}
const caseData = {
  case: id,
  revision: 2,
  origin: 'collected',
  version: 1,
  kind: 'table',
  rule: 'periodic-statements-4',
  rendition: 1,
  public: false,
  failed: false,
  retryable: false,
  batch: null,
  upload_item: null,
  return_to: null,
  returned: null,
  demands: [],
  fields: ['table'],
  candidate: null,
  snapshot: 'a'.repeat(64),
  operation,
  handoff: null,
  checks: [],
  evidence: [],
}
const panel = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QualityPanel csrf={csrf} id={id} actor={actor} revision={2} zh />
    </QueryClientProvider>,
  )

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('接单后断线只查原操作，单岗不请求供给，刷新失败保留本人回执', async () => {
  const actions: string[] = [],
    domains: string[] = []
  let found = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/entry')) return Response.json(login)
      domains.push(url.split('/').at(-1)!)
      const command = JSON.parse(String(init?.body))
      actions.push(command.action)
      if (command.action === 'claim') throw new TypeError('lost')
      if (command.action === 'receipt') {
        expect(command.operation).toBe(operation)
        expect(command.case_id).toBe(id)
        found = true
        return Response.json({ ...state, receipt: operation, revision: 2 })
      }
      if (found && command.action === 'queue') return new Response('', { status: 503 })
      return Response.json(state)
    }),
  )
  const { result } = renderHook(() => useDesk(login))
  await waitFor(() => expect(result.current.waiting).toBe(false))
  await act(() =>
    result.current.execute('governance', 'claim', { operation, case_id: id, revision: 1 }),
  )
  await waitFor(() => expect(result.current.retry).toBeDefined())
  await act(async () => {
    await result.current.retry!()
  })
  expect(actions.filter((a) => a === 'claim')).toHaveLength(1)
  expect(actions).toContain('receipt')
  expect(domains).not.toContain('supply')
  await waitFor(() => expect(result.current.receipt).toBe(operation))
})
it('切换待办队列后质检、出处和取证各保留一个查回入口', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Response.json(url.endsWith('/entry') ? login : state)),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
        <DataDesk initial={login} locale="zh-CN" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  const select = await screen.findByText('可领取')
  fireEvent.click(select)
  await waitFor(() => expect(screen.getAllByText('查回质检决定')).toHaveLength(1))
  expect(screen.getAllByText('查回出处核对结果')).toHaveLength(1)
  expect(screen.getAllByText('按号查回取证记录')).toHaveLength(1)
})

it('只见采集项办理信息，重查撤权后清除原详情', async () => {
  let allowed = true
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => (allowed ? Response.json(caseData) : new Response('', { status: 403 }))),
  )
  panel()
  await screen.findByText(/领办不授予/)
  allowed = false
  fireEvent.click(screen.getByText('重查质检'))
  await screen.findByRole('alert')
  expect(screen.queryByText(/领办不授予/)).toBeNull()
})
it('不显示异号的证据', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ...caseData, case: crypto.randomUUID() })),
  )
  panel()
  await screen.findByRole('alert')
  expect(screen.queryByText(new RegExp(operation))).toBeNull()
})

const queued = crypto.randomUUID()
const failedCase = { ...caseData, failed: true, retryable: true }
const response = (decision: string) =>
  Response.json({
    case: id,
    revision: 3,
    operation: decision,
    failed: operation,
    queued,
    version: 1,
    rule: caseData.rule,
    kind: 'table',
    at: '2026-12-31T08:00:00Z',
    status: 'queued',
  })
async function submitRetry() {
  await screen.findByText('补做读法')
  fireEvent.click(screen.getByText('补做读法'))
  fireEvent.change(screen.getByLabelText('证据位置'), { target: { value: '原失败凭据' } })
  fireEvent.change(screen.getByLabelText('补做理由'), { target: { value: '已核版本' } })
  fireEvent.click(screen.getByText('确认仅补做此项'))
}

it('补做丢回包只按决定号查回，刷新故障保留回执，撤岗清除', async () => {
  let decision = '',
    writes = 0,
    reads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/retry')) {
        const action = JSON.parse(String(init?.body))
        writes++
        expect(action).toMatchObject({
          failed: operation,
          kind: 'table',
          rule: caseData.rule,
          revision: 2,
          version: 1,
          reason: '已核版本',
          location: '原失败凭据',
        })
        decision = action.operation
        throw new TypeError('lost')
      }
      if (url.includes('/decisions/')) {
        expect(url.endsWith('/' + decision)).toBe(true)
        reads++
        return reads === 1
          ? response(decision)
          : new Response('', { status: reads === 2 ? 503 : 403 })
      }
      return Response.json(failedCase)
    }),
  )
  const view = panel()
  await submitRetry()
  await screen.findByText(/结果待核/)
  view.unmount()
  panel()
  const check = await screen.findByText('查回质检回执')
  expect((screen.getByLabelText('质检决定号') as HTMLInputElement).value).toBe(decision)
  fireEvent.click(check)
  await screen.findByText(/补做已受理/)
  fireEvent.click(screen.getByText('查看补做进度'))
  await screen.findByRole('alert')
  expect(screen.getByText(new RegExp(queued))).toBeTruthy()
  expect(screen.getByText(new RegExp(decision))).toBeTruthy()
  fireEvent.click(screen.getByText('查看补做进度'))
  await waitFor(() => expect(screen.queryByText(new RegExp(queued))).toBeNull())
  expect([writes, reads]).toEqual([1, 3])
})

it.each([200, 409])('明确受理或拒绝后不重发 %i', async (status) => {
  let writes = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/retry')) {
        writes++
        const action = JSON.parse(String(init?.body))
        return status === 200
          ? response(action.operation)
          : Response.json({ code: 'reading_changed' }, { status })
      }
      return Response.json(failedCase)
    }),
  )
  panel()
  await submitRetry()
  await screen.findByText(status === 200 ? /补做已受理/ : /未受理/)
  expect(writes).toBe(1)
  expect(sessionStorage.length).toBe(0)
})

const candidate = {
  operation: crypto.randomUUID(),
  rendition: 2,
  rule: 'periodic-statements-5',
  verified: true,
  evidence: [],
  checks: [],
}
const demand = crypto.randomUUID()
const corrected = { ...caseData, failed: true, candidate, demands: [demand] }

it('核验候选后按原决定号恢复，重查失败不重签，撤岗清除回执', async () => {
  let operationId = '',
    writes = 0,
    reads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/accept')) {
        const body = JSON.parse(String(init?.body))
        expect(body).toMatchObject({
          revision: 2,
          source: operation,
          candidate: candidate.operation,
          field: 'table',
          snapshot: corrected.snapshot,
          reason: '核对后通过',
          location: '读法第 2 版',
        })
        operationId = body.operation
        writes++
        throw new TypeError('lost')
      }
      if (url.includes('/decisions/')) {
        expect(url.endsWith('/' + operationId)).toBe(true)
        reads++
        if (reads > 1) return new Response('', { status: reads === 2 ? 503 : 403 })
        return Response.json({
          case: id,
          revision: 3,
          operation: operationId,
          source: operation,
          candidate: candidate.operation,
          kind: 'table',
          version: 1,
          rule: candidate.rule,
          rendition: 2,
          field: 'table',
          location: '读法第 2 版',
          at: '2026-12-31T08:00:00Z',
        })
      }
      return Response.json(corrected)
    }),
  )
  const view = panel()
  await screen.findByText('通过本项')
  expect(screen.queryByText('补做读法')).toBeNull()
  expect(screen.getByText(new RegExp(demand))).toBeTruthy()
  fireEvent.click(screen.getByText('通过本项'))
  fireEvent.change(screen.getByLabelText('证据位置'), { target: { value: '读法第 2 版' } })
  fireEvent.change(screen.getByLabelText('通过理由'), { target: { value: '核对后通过' } })
  fireEvent.click(screen.getByText('确认通过本项'))
  await screen.findByText(/结果待核/)
  view.unmount()
  panel()
  fireEvent.click(await screen.findByText('查回质检回执'))
  await screen.findByText(/本项已通过/)
  fireEvent.click(screen.getByText('重查决定'))
  await screen.findByRole('alert')
  expect(screen.getByText(new RegExp(operationId))).toBeTruthy()
  fireEvent.click(screen.getByText('重查决定'))
  await waitFor(() => expect(screen.queryByText(/本项已通过/)).toBeNull())
  expect([writes, reads]).toEqual([1, 3])
})

it('缺证候选不能通过，私有回包夹带证据即停', async () => {
  let extra = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...corrected,
        candidate: {
          ...candidate,
          verified: false,
          checks: extra
            ? [
                {
                  check: 'private',
                  period_end: '2026-03-31',
                  consolidation: 'parent',
                  passed: null,
                  diff: null,
                  missing: [],
                  issues: [],
                  rows: {},
                },
              ]
            : [],
        },
      }),
    ),
  )
  panel()
  await screen.findByText(/候选读法未通过必要检查/)
  expect(screen.queryByText('通过本项')).toBeNull()
  extra = true
  fireEvent.click(screen.getByText('重查质检'))
  await screen.findByRole('alert')
  expect(screen.queryByText(new RegExp(candidate.operation))).toBeNull()
})

it.each(['upload', 'knowfeed'])('只退回指定来源，丢失回包后按决定号读取 %s', async (target) => {
  const handoff = target === 'knowfeed' ? crypto.randomUUID() : null
  const sample = {
    ...failedCase,
    origin: handoff ? 'collected' : 'upload',
    handoff,
    batch: handoff ? null : crypto.randomUUID(),
    upload_item: handoff ? null : crypto.randomUUID(),
    return_to: target,
  }
  let decision = '',
    writes = 0,
    reads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        writes++
        expect(url.endsWith('/return')).toBe(true)
        const body = JSON.parse(String(init.body))
        decision = body.operation
        expect(body).toEqual({
          operation: decision,
          source: operation,
          revision: 2,
          field: 'table',
          snapshot: sample.snapshot,
          problem: 'format',
          location: '表头',
          reason: '请核实单位',
        })
        throw new TypeError('lost')
      }
      if (url.includes('/decisions/')) {
        expect(url.endsWith('/' + decision)).toBe(true)
        if (++reads > 1) return new Response('', { status: 503 })
        return Response.json({
          case: id,
          revision: 3,
          operation: decision,
          source: operation,
          target,
          handoff,
          problem: 'format',
          field: 'table',
          location: '表头',
          kind: 'table',
          version: 1,
          rule: sample.rule,
          at: state.at,
        })
      }
      return Response.json(sample)
    }),
  )
  const first = panel()
  fireEvent.click(await screen.findByText('补做或退回来源'))
  fireEvent.change(screen.getByLabelText('质检处理'), { target: { value: 'return' } })
  fireEvent.change(screen.getByLabelText('来源问题'), { target: { value: 'format' } })
  fireEvent.change(screen.getByLabelText('证据位置'), { target: { value: '表头' } })
  fireEvent.change(screen.getByLabelText('退回理由'), { target: { value: '请核实单位' } })
  fireEvent.click(screen.getByText('确认退回本项'))
  await screen.findByText(/结果待核/)
  first.unmount()
  panel()
  fireEvent.click(await screen.findByText('查回质检回执'))
  await screen.findByText(handoff ? /等待供给岗核对/ : /等待本人补件/)
  fireEvent.click(screen.getByText('重查决定'))
  await screen.findByRole('alert')
  expect(screen.getByText(new RegExp(decision))).toBeTruthy()
  expect([writes, reads]).toEqual([1, 2])
})
it.each(['原项', '异号'])('采集岗只看本人原尝试，拒绝后清除详情 %s', async (mode) => {
  const job = crypto.randomUUID(),
    attempt = crypto.randomUUID(),
    duty = 'knowfeed.collect_ops'
  const person: Identity = { ...login, areas: ['supply'] }
  const session = {
    ...state,
    app: 'knowfeed',
    policy: policy.supply.version,
    current: duty,
    assigned: [duty],
  }
  const item = {
    id,
    duty,
    label: '原件质检退回',
    kind: 'return',
    action: 'detail',
    assigned: true,
    revision: 2,
    received_at: state.at,
    due_at: null,
    rank: 1,
  }
  const proof = {
    job,
    attempt,
    delivery: crypto.randomUUID(),
    channel: 'public',
    document: 'notice-1',
    started: state.at,
    finished: state.at,
    request: {
      sequence: 1,
      operation,
      source: crypto.randomUUID(),
      handoff: crypto.randomUUID(),
      material_id: crypto.randomUUID(),
      version_no: 1,
      sha256: '2'.repeat(64),
      kind: 'pages',
      rule: 'pages-1',
      field: 'page',
      problem: 'content',
      location: '第七页',
      reason: '页码缺失',
    },
  }
  let allowed = true
  const actions: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/entry')) return Response.json(person)
      const command = JSON.parse(String(init?.body))
      actions.push(command.action)
      if (command.action === 'queue') return Response.json({ ...session, items: [item], count: 1 })
      if (command.action === 'detail') {
        if (!allowed) return new Response('', { status: 403 })
        return Response.json({
          ...session,
          items: [{ ...item, id: mode === '异号' ? crypto.randomUUID() : id }],
          source_id: crypto.randomUUID(),
          source_review: proof,
        })
      }
      return Response.json(session)
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
        <DataDesk initial={person} locale="zh-CN" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  const view = await screen.findByText('查看')
  await act(async () => {
    fireEvent.click(view)
  })
  if (mode === '原项') {
    await screen.findByText(new RegExp(attempt))
    expect(screen.getByText(new RegExp(job))).toBeInTheDocument()
    allowed = false
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(screen.queryByText(new RegExp(attempt))).toBeNull())
  } else {
    await waitFor(() => expect(actions).toContain('detail'))
  }
  expect(screen.queryByText(new RegExp(job))).toBeNull()
  expect(actions.every((a) => ['queue', 'context', 'detail'].includes(a))).toBe(true)
})
