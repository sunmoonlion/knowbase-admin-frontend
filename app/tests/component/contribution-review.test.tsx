import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { ContributionPanel } from '@/features/data-desk/ui/contribution-review'
import type { Identity, Row } from '@/features/data-desk/model/desk'
import messages from '@/messages/zh-CN.json'

const id = crypto.randomUUID(),
  application = crypto.randomUUID()
const user: Identity = {
  areas: ['governance'],
  actor: crypto.randomUUID(),
  csrf: 'secret',
  name: '审核',
}
const at = '2027-01-02T00:12:00Z'
const target: Row = {
  id,
  revision: 2,
  rank: 1,
  received_at: at,
  due_at: null,
  area: 'governance',
  kind: 'contribution',
  label: '审核公开贡献',
  action: 'detail',
  duty: 'knowbase.contribution',
  assigned: true,
  filing: { application, title: '月刊', signature: null, media: null },
}
const copy = {
  case: id,
  revision: 2,
  submission: 4,
  version: 1,
  application,
  disclosure: {
    title: '月刊',
    body: '本期目录',
    source: '编委会',
    signature: null,
    attachment: null,
  },
  duplicates: 1,
  advice: [],
  missing: [],
  digest: 'e'.repeat(64),
  preview: '2'.repeat(64),
  previous: null,
  permission: 'license',
  evidence: '授权号 92',
  received: at,
  sha256: 'b'.repeat(64),
}
type Write = Record<string, unknown>
const requests: Write[] = []
function show(respond: (url: string, body?: Write) => Response, detail = true) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      requests.push(body)
      expect(new Headers(init.headers).get('X-CSRF-Token')).toBe(user.csrf)
      return respond(url, body)
    }
    return respond(url)
  })
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
      <QueryClientProvider client={new QueryClient()}>
        <ContributionPanel user={user} target={detail ? target : undefined} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
  requests.length = 0
  window.history.replaceState(null, '', '/')
})
async function choose(name: string) {
  fireEvent.click(await screen.findByLabelText(name))
  fireEvent.change(screen.getByLabelText('申请人可见的理由'), {
    target: { value: '请按原出处核对' },
  })
}
it('requires correction fields and allowed evidence and only looks up a lost decision', async () => {
  let operation = ''
  const page = show((_, b) => {
    if (!b) return Response.json(copy)
    operation = String(b.operation)
    throw new TypeError('interrupted')
  })
  await choose('退回补正')
  fireEvent.change(screen.getByLabelText('允许补交的材料'), { target: { value: '原许可编号' } })
  fireEvent.click(screen.getByText('核对审核决定'))
  expect(await screen.findByRole('alert')).toHaveTextContent('选择待补字段')
  expect(requests).toHaveLength(0)
  fireEvent.click(screen.getByLabelText('出处'))
  fireEvent.click(screen.getByText('核对审核决定'))
  fireEvent.click(screen.getByText('确认退回补正'))
  await screen.findByText(/结果待查，请仅按原操作号/)
  expect(requests[0]).toMatchObject({
    operation,
    action: 'return',
    preview: copy.preview,
    submission: 4,
    revision: 2,
    fields: ['source'],
    materials: '原许可编号',
  })
  page.unmount()
  show((url) => {
    expect(url).toContain('/receipts/' + operation)
    return Response.json({
      at,
      case: id,
      submission: 4,
      application,
      operation,
      digest: copy.digest,
      reason: '请按原出处核对',
      action: 'return',
      fields: ['source'],
      materials: '原许可编号',
    })
  }, false)
  fireEvent.click(await screen.findByRole('button', { name: '查回审核决定' }))
  await waitFor(() => expect(screen.getByLabelText('审核回执')).toHaveTextContent(operation))
  expect(sessionStorage.length).toBe(0)
  expect(requests).toHaveLength(1)
})
it('blocks approval on missing permission', async () => {
  show(() => Response.json({ ...copy, missing: ['unavailable'] }))
  expect(await screen.findByLabelText('通过')).toBeDisabled()
  expect(screen.queryByText('保存送审附件供核对')).toBeNull()
  expect(requests).toHaveLength(0)
})
it('removes the submitted copy on a changed assignment', async () => {
  show((_, b) => (b ? Response.json({ code: 'forbidden' }, { status: 403 }) : Response.json(copy)))
  await choose('通过')
  fireEvent.click(screen.getByText('核对审核决定'))
  fireEvent.click(screen.getByText('确认通过'))
  await screen.findByText('当前岗位已无权查看。')
  expect(screen.queryByText('本期目录')).toBeNull()
  expect(requests).toHaveLength(1)
})
