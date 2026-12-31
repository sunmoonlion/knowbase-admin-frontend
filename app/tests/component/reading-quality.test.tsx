import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { QualityPanel } from '@/features/data-desk/ui/quality-panel'
import { useDesk } from '@/features/data-desk/api/use-desk'
import { policy, type Identity } from '@/features/data-desk/model/desk'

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
      if (url.includes('/retries/')) {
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
  const check = await screen.findByText('查回补做回执')
  expect((screen.getByLabelText('补做决定号') as HTMLInputElement).value).toBe(decision)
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
