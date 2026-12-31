import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ReadingIndexes, Diagnostics } from '@/features/data-desk/ui/reading-indexes'
import { findNavigationItem } from '@/lib/navigation'
import { canPerform } from '@/lib/staff-access'

it('旧入库深链不再匹配，质检岗位按正文索引查回', () => {
  expect(findNavigationItem('/zh-CN/knowledge/ingestions')).toBeUndefined()
  expect(findNavigationItem('/en/knowledge/reading-indexes')?.requiredRoles).toEqual([
    'knowbase.intake',
  ])
})

const id = () => crypto.randomUUID()
const actor = id(),
  csrf = 'x'.repeat(32)
const row = {
  job: id(),
  material: id(),
  reading: id(),
  case: id(),
  version: 2,
  edition: 3,
  purpose: 'web',
  rule: 'original-text-1',
  revision: 2,
  snapshot: 'a'.repeat(64),
  queued: '2026-12-31T12:00:00Z',
  updated: '2026-12-31T12:02:00Z',
  step: 1,
  generation: 0,
  progress: null,
  status: 'external_api_error',
  failure: 'external_api_error',
  mine: true,
  assigned: true,
  action: 'retry',
  available: false,
}
function receipt(operation: string) {
  return {
    operation,
    case: row.case,
    job: row.job,
    at: row.updated,
    reading: row.reading,
    purpose: row.purpose,
    action: row.action,
    generation: 1,
  }
}
function show(zh = true) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ReadingIndexes actor={actor} csrf={csrf} zh={zh} caseId={row.case} />
    </QueryClientProvider>,
  )
}
afterEach(() => {
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it.each(['lost', 'wrong job'])(
  'keeps the original ID after %s and never sends again',
  async (mode) => {
    let operation = '',
      writes = 0,
      reads = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, opt: RequestInit) => {
        if (url.includes('/index-cases/')) {
          writes++
          expect(url).toBe('/api/knowledge/index-cases/' + row.case)
          expect(opt.method).toBe('POST')
          expect(new Headers(opt.headers).get('X-CSRF-Token')).toBe(csrf)
          const body = JSON.parse(String(opt.body))
          operation = body.operation
          expect(body).toEqual({
            operation,
            action: 'retry',
            job: row.job,
            revision: 2,
            snapshot: row.snapshot,
            reason: '核对版本',
          })
          if (mode === 'lost') throw new Error('offline')
          return Response.json({ ...receipt(operation), job: id() })
        }
        if (url.includes('/index-receipts/')) {
          reads++
          expect(url).toBe('/api/knowledge/index-receipts/' + operation)
          return Response.json(receipt(operation))
        }
        if (reads) throw new Error('latest unavailable')
        return Response.json({ items: [row], more: false })
      }),
    )
    const view = show()
    const send = await screen.findByRole('button', { name: '重试本项索引' })
    fireEvent.change(screen.getByLabelText('处理理由'), { target: { value: '核对版本' } })
    fireEvent.click(send)
    fireEvent.click(send)
    await screen.findByText(/暂未查到确定回执/)
    expect(screen.queryByText('重试已受理')).toBeNull()
    expect(operation).toMatch(/^[a-f0-9-]{36}$/)
    view.unmount()
    show()
    const original = await screen.findByDisplayValue(operation)
    expect(original).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: '重试本项索引' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '查回' }))
    await screen.findByText('重试已受理')
    await screen.findByText(/无法取得最新进展/)
    expect(screen.getByText(new RegExp(operation))).toBeVisible()
    expect([writes, reads]).toEqual([1, 1])
  },
)
it('shows only verification for the assigned unknown operation', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        items: [
          {
            ...row,
            action: 'verify',
            status: 'reconciliation_required',
            failure: 'parse_unobserved',
            purpose: 'evidence',
          },
        ],
        more: false,
      }),
    ),
  )
  show(false)
  await screen.findByRole('button', { name: 'Verify and resume' })
  expect(screen.queryByRole('button', { name: 'Retry this index' })).toBeNull()
  expect(screen.getByText('Evidence retrieval')).toBeVisible()
  expect(screen.getByText(/Parse timed out/)).toBeVisible()
})
it('limits configuration checks to the operations role and excludes intake actions', async () => {
  expect(canPerform(['knowbase.intake'], 'check_ragflow_config')).toBe(false)
  expect(canPerform(['knowbase.operations'], 'check_ragflow_config')).toBe(true)
  expect(canPerform(['knowbase.operations'], 'index_decide')).toBe(false)
  const fetch = vi.fn(async () =>
    Response.json({ enabled: true, reachable: true, has_default_embedding: false, ready: false }),
  )
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Diagnostics zh />
    </QueryClientProvider>,
  )
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '检查取证服务配置' }))
  await screen.findByText('未配置默认向量模型')
  expect(fetch).toHaveBeenCalledTimes(1)
})
