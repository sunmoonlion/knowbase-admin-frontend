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
  operation,
  handoff: null,
  checks: [],
  evidence: [],
}
const panel = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QualityPanel id={id} actor={actor} revision={2} zh />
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
