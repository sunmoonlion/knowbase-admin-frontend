import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { Evidence } from '@/components/admin/private-evidence'
import messages from '@/messages/zh-CN.json'
import { record, type Inspection } from '@/contracts/private-evidence'

const t = messages.userData.evidence
const applicant = { actor: 'examiner', csrf: 'csrf', id: crypto.randomUUID(), revision: 2 }
const reviewer = { actor: 'reviewer', csrf: 'csrf', id: crypto.randomUUID(), revision: 2 }
const root = '/api/admin/v1/user-data/'
const path = root + 'cases/' + applicant.id + '/evidence'
const material = crypto.randomUUID()
const fields = { table: crypto.randomUUID(), original: crypto.randomUUID() }
const at = '2027-01-01T01:00:00Z',
  expires = '2027-01-01T01:05:00Z'
const request: Inspection = {
  case: reviewer.id,
  origin: applicant.id,
  material,
  submitted: at,
  checked: at,
  application: {
    version: 1,
    fields,
    minutes: 10,
    purpose: 'appeal',
    operation: crypto.randomUUID(),
    revision: 2,
    export: false,
  },
  decision: null,
  ended: null,
  state: 'pending',
  latest: null,
  count: 0,
}
const decision = {
  operation: crypto.randomUUID(),
  revision: 2,
  reason: 'narrowed',
  outcome: 'approve',
  minutes: 5,
  fields: ['table'],
  at,
  expires,
  export: false,
} as const
const approved = { ...request, state: 'approved', decision }
const scope = { eligible: true, material, version: 1, fields, export: false, request: null }
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
const control = (name: string) => screen.getByRole('button', { name })
function page(review = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>
        <Evidence
          target={review ? { ...reviewer, mode: 'review' } : { ...applicant, mode: 'apply' }}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
afterEach(() => {
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('does not offer unassigned access or trust an expanded approval', async () => {
  vi.stubGlobal('fetch', async () => json({ eligible: false }))
  page()
  await screen.findByText(t.role)
  expect(screen.queryByText(t.preview)).toBeNull()
  expect(
    record.safeParse({ ...approved, decision: { ...decision, fields: ['text'] } }).success,
  ).toBe(false)
  expect(record.safeParse({ ...approved, decision: { ...decision, export: true } }).success).toBe(
    false,
  )
})

it('previews pins, recovers only the operation after disconnection, retains the receipt on 503 and clears on denial', async () => {
  let status = 200,
    op = '',
    writes = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      expect(url).toBe(path)
      const body = JSON.parse(String(init.body))
      expect(body.fields).toEqual({ table: fields.table })
      expect(body.purpose).toBe('appeal')
      op = body.operation
      writes++
      status = 503
      throw new TypeError('lost')
    }
    if (url === path + '?revision=2') return json(scope, status)
    expect(url).toBe(root + 'evidence/receipts/' + op)
    return json(
      {
        request: {
          ...request,
          application: {
            ...request.application,
            operation: op,
            minutes: 15,
            fields: { table: fields.table },
          },
        },
        access: null,
      },
      status === 403 ? 403 : 200,
    )
  })
  page()
  fireEvent.change(await screen.findByLabelText(t.purpose), { target: { value: 'appeal' } })
  fireEvent.click(screen.getByLabelText(t.table))
  fireEvent.click(control(t.preview))
  await screen.findByText(new RegExp(fields.table))
  expect(writes).toBe(0)
  fireEvent.click(control(t.confirm))
  await screen.findByText(t.offline)
  expect(screen.getByText(new RegExp(op))).toBeTruthy()
  expect(screen.queryByText(t.confirm)).toBeNull()
  status = 403
  fireEvent.click(control(t.refresh))
  await screen.findByText(t.denied)
  expect(screen.queryByText(new RegExp(material))).toBeNull()
  expect(writes).toBe(1)
})

it('limits approval to selected fields and resolves a lost approval without granting inspection', async () => {
  let op = '',
    writes = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      expect(body.fields).toEqual(['table'])
      expect(body.minutes).toBe(5)
      expect(body.reason).toBe('narrowed')
      op = body.operation
      writes++
      throw new TypeError('lost')
    }
    if (url.endsWith('/review?revision=2')) return json(request)
    expect(url).toBe(root + 'evidence/receipts/' + op)
    return json({
      request: { ...approved, decision: { ...decision, operation: op } },
      access: null,
    })
  })
  page(true)
  fireEvent.click(await screen.findByLabelText(t.table))
  fireEvent.change(screen.getByLabelText(t.duration), { target: { value: '5' } })
  fireEvent.click(control(t.approve))
  await screen.findByText(t.narrowed)
  expect(writes).toBe(1)
  expect(screen.queryByText(t.approve)).toBeNull()
  expect(screen.queryByRole('button', { name: /查阅 · / })).toBeNull()
})

it('drops private contents when authority ends, never caches or reloads a part', async () => {
  let op = '',
    writes = 0,
    status = 200
  const access = () => ({
    operation: op,
    action: 'view',
    at,
    field: 'table',
    part: 0,
    size: 7,
    more: true,
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      writes++
      const body = JSON.parse(String(init.body))
      op = body.operation
      expect(body.approval).toBe(decision.operation)
      expect(body.field).toBe('table')
      return json({ receipt: access(), content: 'private', filename: null, checked: at, expires })
    }
    if (url === path + '?revision=2') return json({ ...scope, request: approved }, status)
    return json({ request: approved, access: access() }, status)
  })
  page()
  const read = await screen.findByRole('button', { name: '查阅 · ' + t.table })
  expect(screen.queryByRole('button', { name: /导出 · / })).toBeNull()
  fireEvent.click(read)
  await screen.findByText('private')
  expect(JSON.stringify(sessionStorage)).not.toContain('private')
  status = 403
  fireEvent.click(control(t.refresh))
  await screen.findByText(t.denied)
  await waitFor(() => expect(screen.queryByText('private')).toBeNull())
  expect(writes).toBe(1)
})
