import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'

import { detail, page } from '@/contracts/governed-editions'
import { RecordBrowser } from '@/features/user-data'
import messages from '@/messages/zh-CN.json'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(location.search) }))
const edition = crypto.randomUUID()
const record = {
  edition,
  material: crypto.randomUUID(),
  case: null,
  revision: null,
  public: true,
  version: 2,
  current: true,
  origin: 'disclosure',
  name: '公开二版',
  subject: 'A',
  doc_type: 'annual_report',
  start: null,
  end: null,
  disclosed: null,
  disabled: false,
  quality: 'missing',
}
const at = '2027-01-01T12:00:00Z'
const digest = 'a'.repeat(64)
const source = {
  edition,
  media: 'text/csv',
  digest,
  location: null,
  received: at,
  size: 15,
  reads: 1,
  references: 2,
  grants: 3,
}
const sample = {
  record,
  versions: [record],
  sources: [source],
  readings: [],
  read_access: 'view',
  editable: true,
  description_revision: 0,
  paths: [],
  saved_paths: [],
  groups: {},
  history: [],
}
const t = messages.userData.records
const answer = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

it('跨版本、含私人标题或未派发的摘要全部拒收', () => {
  const hidden = {
    ...record,
    public: false,
    name: null,
    subject: null,
    doc_type: null,
    case: crypto.randomUUID(),
    revision: 2,
    origin: 'upload',
  }
  const ok = { records: [hidden], after: null, total: 1 }
  expect(page.safeParse(ok).success).toBe(true)
  for (const patch of [
    { owner: 'alice' },
    { name: 'private' },
    { case: null },
    { subject: 'hidden' },
  ])
    expect(page.safeParse({ ...ok, records: [{ ...hidden, ...patch }] }).success).toBe(false)
  expect(detail.safeParse(sample).success).toBe(true)
  expect(
    detail.safeParse({ ...sample, sources: [{ ...source, edition: crypto.randomUUID() }] }).success,
  ).toBe(false)
  expect(detail.safeParse({ ...sample, record: hidden, versions: [hidden] }).success).toBe(false)
})

const outcomes = ['classification', 'read', 'revoked', 'expired']
it.each(outcomes)('提交 %s 成功后断线，只查原号不重放', async (state) => {
  const revoked = state === 'revoked' || state === 'expired'
  const kind = revoked ? 'read' : state
  const editing = kind === 'classification'
  const calls: string[] = []
  let status = 200
  let reply: Record<string, unknown> | undefined
  const base = '/api/admin/v1/user-data/records'
  const path = base + '/' + edition
  const load = vi.fn(async (url: string, init: RequestInit) => {
    if (url === base + '/options')
      return answer({
        categories: {},
        types: {},
        catalog: {
          classification_revision: 1,
          industries: [{ code: 'ind_0021', label: '银行', active: true, parent: null }],
          specialties: [],
        },
      })
    if (url === path)
      return answer(
        status === 200 ? (revoked && reply ? { ...sample, read_access: 'receipt' } : sample) : {},
        status,
      )
    if (url === path + '/classification/preview')
      return answer({ signature: digest, before: [], after: ['银行'] })
    if (url === path + '/' + kind) {
      calls.push(url)
      const { operation } = JSON.parse(String(init.body))
      reply = editing
        ? {
            operation,
            edition,
            at,
            revision: 1,
            reason: '复核来源',
            before: [],
            after: ['银行'],
            signature: digest,
          }
        : {
            operation,
            edition,
            at,
            part: 0,
            pin: edition,
            field: 'original',
            size: 15,
            more: false,
            content: null,
          }
      if (state === 'expired') return answer({ ...reply, content: 'withdrawn text' })
      return answer({}, 503)
    }
    if (reply && url === base + (editing ? '/receipts/' : '/reads/') + reply.operation) {
      if (!revoked) status = 503
      return answer(reply)
    }
    return answer({}, 404)
  })
  vi.stubGlobal('fetch', load)
  window.history.replaceState(null, '', '?edition=' + edition)
  render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={new QueryClient()}>
        <RecordBrowser actor="examiner" csrf="sample" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
  if (editing) {
    fireEvent.click(await screen.findByText(t.edit))
    fireEvent.change(screen.getByRole('combobox', { name: '添加服务行业' }), {
      target: { value: 'ind_0021' },
    })
    fireEvent.click(screen.getByText(t.preview))
    fireEvent.change(await screen.findByLabelText(t.reason), { target: { value: '复核来源' } })
    fireEvent.click(screen.getByText(t.save))
  } else fireEvent.click(await screen.findByText(t.original))
  if (state === 'expired') {
    await screen.findByText(t.receiptOnly)
    expect(screen.queryByText(t.original)).toBeNull()
    expect(screen.queryByText('withdrawn text')).toBeNull()
    expect(screen.getByText(t.checked)).toBeTruthy()
    expect(calls).toHaveLength(1)
    return
  }
  await screen.findByText(t.unknown)
  const op = String(reply?.operation)
  expect(
    sessionStorage.getItem(base + (editing ? '/receipts' : '/reads') + '.pending.examiner'),
  ).toBe(op)
  const button = screen
    .getAllByRole('button', { name: t.lookup })
    .find((b) => !b.hasAttribute('disabled'))
  if (!button) throw new Error('missing original lookup')
  fireEvent.click(button)
  await waitFor(() =>
    expect(
      screen.getByText(editing ? '已保存描述修订 1' : t.checked, { exact: false }),
    ).toBeTruthy(),
  )
  if (revoked) {
    await waitFor(() => expect(screen.queryByText(t.original)).toBeNull())
    expect(screen.getByText(t.checked)).toBeTruthy()
    expect(screen.getByText(new RegExp(op))).toBeTruthy()
    expect(calls).toHaveLength(1)
    return
  }
  await screen.findByText(t.unavailable, { exact: false })
  expect(screen.getByText(editing ? '已保存描述修订 1' : t.checked, { exact: false })).toBeTruthy()
  expect(screen.getByText(new RegExp(op))).toBeTruthy()
  status = 403
  fireEvent.click(screen.getByText(t.refresh))
  await screen.findByText(t.denied)
  expect(screen.queryByText(new RegExp(op))).toBeNull()
  expect(window.location.search).toContain(op)
  expect(sessionStorage.length).toBe(0)
  expect(calls).toHaveLength(1)
})
