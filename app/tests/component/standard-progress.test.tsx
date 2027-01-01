import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Standards } from '@/features/standards'

const publication = crypto.randomUUID()
const item = crypto.randomUUID()
const attempt = crypto.randomUUID()
const batch = {
  publication,
  last: publication,
  revision: 'statements#' + publication,
  paused: false,
  reversed_by: null,
  can_control: true,
  pending: 1,
  sent: 1,
  applied: 0,
  failed: 1,
  superseded: 0,
  more: false,
  row: null,
  rule: null,
  meaning: null,
  available: true,
  items: [
    {
      id: item,
      name: 'A.pdf',
      subject: '600063.SH',
      material: crypto.randomUUID(),
      version: 1,
      edition: 2,
      reading: 'table',
      result: null,
      state: 'failed',
      attempt,
      reason: 'balance',
      can_retry: true,
    },
    {
      id: crypto.randomUUID(),
      name: null,
      subject: null,
      material: null,
      version: null,
      edition: null,
      reading: 'table',
      result: null,
      state: 'sent',
      attempt: crypto.randomUUID(),
      reason: null,
      can_retry: false,
    },
  ],
}
const session = {
  actor: crypto.randomUUID(),
  csrfToken: 'a'.repeat(32),
  maintainer: true,
  zh: true,
}
const view = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Standards session={session} tab="releases" row={null} query={'publication=' + publication} />
    </QueryClientProvider>,
  )

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it.each(['pause', 'resume', 'retry', 'rollback'] as const)(
  '重算操作 %s 延迟回执和进度读取中断时只查本人原号',
  async (action) => {
    const text = {
      pause: '暂停未派项',
      resume: '恢复未派项',
      retry: '重试这一项',
      rollback: '核对回退范围',
    }[action]
    let sent = 0,
      reads = 0
    let submitted: Record<string, string> = {}
    const scope = 'b'.repeat(64)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.includes('/releases/' + publication + '/rollback'))
          return Response.json({
            publication,
            last: publication,
            scope,
            base: batch.revision,
            pending: 1,
            sent: 1,
            restore: 0,
            waiting: 0,
            keep: 0,
            more: false,
            items: [],
          })
        if (url.includes('/releases/' + publication))
          return reads
            ? new Response('', { status: 503 })
            : Response.json({ ...batch, paused: action === 'resume' })
        if (url.includes('/receipts/')) {
          expect(url.endsWith('/receipts/' + submitted.operation)).toBe(true)
          expect(init.method).toBe('GET')
          reads++
          return Response.json({
            ...submitted,
            kind: 'control',
            draft: crypto.randomUUID(),
            version: 1,
            failed_reason: action === 'retry' ? 'balance' : null,
            revision: action === 'rollback' ? 'statements#new' : null,
            restore: 0,
            waiting: 0,
            keep: 0,
          })
        }
        expect(init.method).toBe('POST')
        expect(url.endsWith('/controls')).toBe(true)
        sent++
        submitted = JSON.parse(String(init.body))
        expect(submitted).toMatchObject({
          action,
          publication,
          expected: publication,
          failure: action === 'retry' ? attempt : null,
          scope: action === 'rollback' ? scope : null,
        })
        throw new TypeError('connection interrupted')
      }),
    )
    const first = view()
    fireEvent.click(await screen.findByRole('button', { name: text }))
    const send = await screen.findByRole('button', { name: '确认办理' })
    expect(send).toBeDisabled()
    fireEvent.change(screen.getByLabelText('办理依据'), { target: { value: '已核清单与原版本' } })
    fireEvent.click(screen.getByLabelText('已核对发布号和本次办理范围'))
    fireEvent.click(send)
    expect(await screen.findByText(/未能确定/)).toBeVisible()
    first.unmount()
    view()
    fireEvent.click(await screen.findByRole('button', { name: '按原号查回' }))
    expect(await screen.findByText(/已查到回执/)).toBeVisible()
    expect(screen.getByText(submitted.operation)).toBeVisible()
    expect(screen.getByText('已核清单与原版本')).toBeVisible()
    expect([sent, reads]).toEqual([1, 1])
  },
)

it('已派但没有失败回执时只有查询入口，撤岗后隐藏结果', async () => {
  let count = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.method).toBe('GET')
      return count++
        ? Response.json({ code: 'forbidden' }, { status: 403 })
        : Response.json({ ...batch, can_control: false, items: [batch.items[1]] })
    }),
  )
  view()
  const id = batch.items[1].attempt
  expect(await screen.findByText(id)).toBeVisible()
  expect(screen.queryByRole('button', { name: '重试这一项' })).toBeNull()
  expect(screen.queryByRole('button', { name: '暂停未派项' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '重查进度' }))
  expect(await screen.findByText(/当前岗位/)).toBeVisible()
  expect(screen.queryByText(id)).toBeNull()
})
