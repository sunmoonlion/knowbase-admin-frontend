import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkPanel } from '@/features/user-data/ui/meaning-work'
import type { Desk, Document, Impact, Receipt } from '@/contracts/meaning-work'
import messages from '@/messages/zh-CN.json'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(location.search) }))
const path = '/api/admin/v1/user-data/meaning-work'
const digest = 'a'.repeat(64)
const context = 'b'.repeat(64)
const batch = crypto.randomUUID()
const head = crypto.randomUUID()
const term = crypto.randomUUID()
const code = 'annual_report'
const draft: Document = {
  kind: 'role',
  name: '新名称',
  description: '对披露负责的主体',
  positive: '报告主体',
  negative: '同行',
  applies: '合并范围',
  excludes: '可比公司',
  basis: '扉页',
  aliases: [],
  since: null,
  until: null,
  classification: { revision: 1, industry: null, service_industries: [], specialties: [] },
}
const impact: Impact = {
  digest,
  sequence: 1,
  clearance: null,
  usage: null,
  usage_digest: null,
  checked: null,
  current: null,
  affected: [],
  similar: [],
  references: [],
  issues: [],
  dependencies: [],
}
const record: Receipt = {
  batch,
  code,
  context,
  term,
  operation: head,
  version: head,
  revision: 2,
  name: draft.name,
  kind: 'role',
  created_at: '2027-01-01T01:00:00Z',
  actor: 'editor',
  action: 'save',
  document: draft,
  digest,
  impact,
  base: null,
  reason: null,
  sequence: null,
  manifest: null,
}
const prior = crypto.randomUUID()
const desk: Desk = {
  origins: [
    {
      context,
      source: 'knowbase.document',
      scope: 'public',
      title: null,
      valid_until: null,
      revision: '2.2',
      edition: 'uses-2',
      release_id: 'foundation-2',
      purpose: 'document_description',
      material: digest,
      permission: digest,
    },
  ],
  grants: { [context]: { draft: true, publish: true, review: true } },
  sources: [
    {
      context,
      digest,
      code,
      batch,
      concept: { code, kind: 'document_type', label: '年报', aliases: [], attributes: {} },
    },
  ],
  states: [
    {
      version: crypto.randomUUID(),
      operation: prior,
      usage: null,
      revision: 1,
      sequence: 1,
      digest,
      status: 'available',
      document: { ...draft, name: '原名称' },
    },
  ],
  history: [record],
  options: [],
  industries: [],
  specialties: [],
  classification: 1,
  current: record,
  actions: ['save', 'submit', 'cancel'],
  more: false,
  records: [record],
}
function open() {
  const client = new QueryClient()
  const view = render(
    <NextIntlClientProvider messages={messages} locale="zh-CN" timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>
        <WorkPanel actor="editor" csrfToken="token" mapping={false} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
  return { client, ...view }
}
function button(name: string) {
  return screen.getByRole('button', { name })
}
async function prepare() {
  history.replaceState(null, '', '/?view=definitions&operation=' + head)
  const view = open()
  await screen.findByText(/最新办理 · 新名称/)
  const form = button('预览提交复核').closest('form')
  if (!form) throw new Error('no decision form')
  const input = form.querySelector('textarea')
  if (!input) throw new Error('no reason field')
  fireEvent.change(input, { target: { value: '已复核依据' } })
  fireEvent.click(button('预览提交复核'))
  await screen.findByRole('button', { name: '确认提交复核' })
  return view
}
afterEach(() => {
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/')
  sessionStorage.clear()
})

it('新版改稿时紧急撤销的是所选旧版，核对时不提交', async () => {
  history.replaceState(null, '', '/?view=definitions&operation=' + head)
  let checked = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'GET') return Response.json(desk)
    expect(url).toBe(path + '/preview')
    const body = JSON.parse(String(init.body))
    expect(body.base).toBe(prior)
    expect(body.action).toBe('block')
    checked = true
    return Response.json(impact)
  })
  open()
  await screen.findByText(/最新办理 · 新名称/)
  fireEvent.change(screen.getAllByLabelText('办理理由')[0], { target: { value: '原许可撤回' } })
  fireEvent.click(button('预览紧急撤销'))
  expect(await screen.findByRole('button', { name: '确认紧急撤销' })).toBeVisible()
  expect(checked).toBe(true)
  expect(screen.getByText('原名称')).toBeVisible()
  expect(screen.getByText('新名称')).not.toBeVisible()
  fireEvent.click(button('返回核对'))
  expect(screen.getByText('新名称')).toBeVisible()
})

it('提交回包中断后重开只查原号，最新决定失联仍保留原文和回执', async () => {
  let writes = 0,
    reads = 0,
    id = ''
  vi.stubGlobal('fetch', async (url: string, opt: RequestInit) => {
    if (url === path + '/preview') return Response.json(impact)
    if (opt.method === 'POST') {
      writes++
      const body = JSON.parse(String(opt.body))
      expect(body.change).toEqual({
        base: head,
        action: 'submit',
        reason: '已复核依据',
        batch,
        code,
      })
      id = body.operation
      throw new Error('interrupted')
    }
    if (id && url === path + '/' + id) {
      reads++
      return Response.json({ ...record, operation: id, action: 'submit', reason: '已复核依据' })
    }
    return reads ? Response.json({}, { status: 503 }) : Response.json(desk)
  })
  const first = await prepare()
  const send = button('确认提交复核')
  fireEvent.click(send)
  fireEvent.click(send)
  expect(await screen.findByText(/结果待核/)).toBeVisible()
  first.unmount()
  open()
  expect(await screen.findByText('待核办理号 · ' + id)).toBeVisible()
  fireEvent.click(button('查回决定'))
  expect(await screen.findByText(/最新状态暂时无法读取/)).toBeVisible()
  expect(screen.getByText('办理回执 · ' + id)).toBeVisible()
  expect(screen.getByLabelText('办理号')).toHaveValue(id)
  expect(screen.getByText('办理理由 · 已复核依据')).toBeVisible()
  expect([writes, reads]).toEqual([1, 1])
  expect(sessionStorage.length).toBe(0)
})

it('预览后撤权，清除受限记录和确认操作', async () => {
  let allowed = true
  vi.stubGlobal('fetch', async (url: string) =>
    allowed
      ? Response.json(url.endsWith('/preview') ? impact : desk)
      : Response.json({}, { status: 403 }),
  )
  const { client } = await prepare()
  allowed = false
  await client.refetchQueries()
  await waitFor(() => expect(screen.queryByText('新名称')).toBeNull())
  expect(screen.queryByText('确认提交复核')).toBeNull()
  expect(screen.getByRole('alert')).toHaveTextContent('核实授权')
})

it('已确认撤权不再保留待核号，也不误报为字段错误', async () => {
  let posts = 0
  vi.stubGlobal('fetch', async (url: string, opt: RequestInit) => {
    if (url.endsWith('/preview')) return Response.json(impact)
    if (opt.method === 'POST') {
      posts++
      return Response.json({ code: 'forbidden', message_key: 'forbidden' }, { status: 403 })
    }
    return Response.json(desk)
  })
  await prepare()
  fireEvent.click(button('确认提交复核'))
  expect(await screen.findByText(/核实授权与回避条件/)).toBeVisible()
  expect(screen.queryByText('新名称')).toBeNull()
  expect(screen.queryByText(/请核对来源、字段/)).toBeNull()
  expect(posts).toBe(1)
  expect(sessionStorage.length).toBe(0)
})
