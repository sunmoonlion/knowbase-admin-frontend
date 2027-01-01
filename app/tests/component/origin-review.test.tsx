import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OriginPanel } from '@/features/data-desk/ui/origin-panel'

const id = crypto.randomUUID()
const point = '2026-12-30T09:00:00Z'
const incoming = {
  delivery: crypto.randomUUID(),
  channel: 'market',
  document: 'example',
  evidence: 'sample',
  name: '样表',
  digest: 'f'.repeat(64),
  received: point,
  fields: { market: '甲' },
  material: null,
  version: null,
  facts: 0,
  references: 0,
  reads: 0,
}
const model = {
  case: id,
  revision: 2,
  rule: '分场次',
  policy: '2',
  kind: 'bulletin',
  received_policy: '1',
  description: '按发行方和场次对照',
  normalized: {},

  reason: 'missing_session',
  can_supplement: true,
  required: ['market', 'session'],
  missing: ['session'],
  incoming,
  prior: null,
}

function show(open = true, client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <OriginPanel
        actor="intake-a"
        csrf={'c'.repeat(32)}
        zh
        id={open ? id : undefined}
        revision={open ? 2 : undefined}
      />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('补证丢回执时跨页面只按原号查回，其他人的回执不显示', async () => {
  let operation = ''
  let commits = 0
  let same = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      if (path.includes('/receipts/')) {
        expect(path.endsWith('/' + operation)).toBe(true)
        return Response.json({
          case: id,
          operation: same ? operation : crypto.randomUUID(),
          revision: 3,
          at: point,
          handoff: incoming.delivery,
          outcome: 'new',
          material: crypto.randomUUID(),
          version: 1,
        })
      }
      if (path.endsWith('/preview')) {
        const data = JSON.parse(String(options.body))
        expect(data.additions).toEqual({ session: '上午' })
        operation = data.operation
        return Response.json({ review: model, outcome: 'new', preview: 'c'.repeat(64) })
      }
      if (path.endsWith('/decide')) {
        commits++
        expect(JSON.parse(String(options.body)).operation).toBe(operation)
        throw new TypeError('lost')
      }
      if (same) return Response.json({ code: 'unavailable' }, { status: 503 })
      return Response.json(model)
    }),
  )
  const view = show()
  fireEvent.change(await screen.findByLabelText('处理方式'), { target: { value: 'supplement' } })
  expect(screen.getByText(/按发行方和场次对照/)).toBeInTheDocument()
  expect(screen.getByText(/送达时采用第 1 版/)).toBeInTheDocument()
  for (const [field, value] of [
    ['场次', '上午'],
    ['证据位置', '交易所公告'],
    ['处理理由', '原文已注明'],
  ]) {
    fireEvent.change(screen.getByLabelText(field), { target: { value } })
  }
  fireEvent.click(screen.getByText('预览处理结果'))
  fireEvent.click(await screen.findByText('确认办理'))
  expect(await screen.findByText(/勿重复提交/)).toBeInTheDocument()
  view.unmount()
  const client = new QueryClient()
  show(true, client)
  fireEvent.click(screen.getByText('查回原操作'))
  await waitFor(() => expect(screen.getByText(/暂未查到/)).toBeInTheDocument())
  same = true
  fireEvent.click(screen.getByText('查回原操作'))
  expect(await screen.findByText(/已办结/)).toHaveTextContent('另存独立发布')
  // A later load by the desk can fail after the original decision was found.
  await act(async () => {
    await expect(
      client.fetchQuery({
        queryKey: ['origin', 'intake-a', id, 2],
        retry: false,
        queryFn: async () => {
          const next = await fetch('/api/admin/v1/user-data/origins/cases/' + id + '?revision=2')
          if (!next.ok) throw new Error(String(next.status))
          return next.json()
        },
      }),
    ).rejects.toThrow('503')
  })
  expect(screen.getByText(new RegExp(operation))).toBeInTheDocument()
  expect(screen.getByText(/已办结/)).toHaveTextContent('另存独立发布')
  expect(commits).toBe(1)
})

it('同版冲突不能通过补填修订覆盖', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      ...model,
      can_supplement: false,
      missing: [],
      reason: 'conflicting_content',
      prior: { ...incoming, name: '旧版' },
    }),
  )
  show()
  expect(await screen.findByText('旧版')).toBeInTheDocument()
  expect(screen.queryByText(/补齐来源依据/)).toBeNull()
})

it('未发布类型保留交接证据，不能通过补填字段推定身份', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      ...model,
      reason: 'unknown_rule',
      kind: 'new_schedule',
      rule: 'new_schedule',
      description: null,
      can_supplement: false,
      required: [],
      missing: [],
    }),
  )
  show()
  expect(await screen.findByText(/尚无适用的身份规则/)).toBeInTheDocument()
  expect(screen.getByText(new RegExp(incoming.delivery))).toBeInTheDocument()
  expect(screen.queryByText(/补齐来源依据/)).toBeNull()
})
