import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  policy: '1',
  reason: 'missing_session',
  can_supplement: true,
  required: ['market', 'session'],
  missing: ['session'],
  incoming,
  prior: null,
}

function show(open = true) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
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
      return Response.json(model)
    }),
  )
  const view = show()
  fireEvent.change(await screen.findByLabelText('处理方式'), { target: { value: 'supplement' } })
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
  show(false)
  fireEvent.click(screen.getByText('查回原操作'))
  await waitFor(() => expect(screen.getByText(/暂未查到/)).toBeInTheDocument())
  same = true
  fireEvent.click(screen.getByText('查回原操作'))
  expect(await screen.findByText(/已办结/)).toHaveTextContent('另存独立发布')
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
