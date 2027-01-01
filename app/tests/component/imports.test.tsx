import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { ImportPanel } from '@/features/user-data/ui/import-panel'
import messages from '@/messages/zh-CN.json'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(location.search) }))

const path = '/api/admin/v1/user-data/meaning-imports'
const source = {
  source: 'knowbase.account',
  scope: 'organization',
  title: '临时受托范围',
  valid_until: '2027-12-25T00:00:00Z',
  revision: '2',
  release_id: 'foundation-2',
  edition: 'uses-2',
  purpose: 'fact_standardization',
  permission: 'a'.repeat(64),
  material: 'b'.repeat(64),
  context: 'c'.repeat(64),
}
const desk = { operation: null, resolved: {}, sources: [source], recent: [] }
const preview = {
  origin: source,
  prior: null,
  digest: 'd'.repeat(64),
  evidence: 'e'.repeat(64),
  rows: [
    {
      code: 'IS.REVENUE',
      label: '营业收入',
      status: 'eligible',
      digest: 'a'.repeat(64),
      original: null,
      received: null,
      replaces: null,
      aliases: [],
      similar: ['IS.BANK_OPERATING_INCOME'],
    },
    {
      code: 'ABSENT',
      label: null,
      status: 'missing',
      digest: null,
      original: null,
      received: null,
      replaces: null,
      aliases: [],
      similar: [],
    },
  ],
}
function page() {
  const client = new QueryClient()
  const view = render(
    <NextIntlClientProvider messages={messages} locale="zh-CN" timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>
        <ImportPanel actor="a" csrfToken="csrf" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
  return { client, ...view }
}
afterEach(() => {
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/')
  sessionStorage.clear()
})

async function inspect() {
  const select = await screen.findByRole('combobox')
  expect(select).toHaveValue('')
  fireEvent.change(select, { target: { value: source.permission } })
  fireEvent.click(screen.getByRole('button', { name: '预览差异' }))
  expect(await screen.findByText(/同名候选.*IS.BANK_OPERATING_INCOME/)).toBeVisible()
  return screen.getByRole('button', { name: '确认暂存并保留异常' })
}

it('暂存回包丢失，重开只按原号查，最新状态失败仍保留已查回的回执', async () => {
  let writes = 0,
    id = '',
    reads = 0
  vi.stubGlobal('fetch', async (url: string, opt: RequestInit) => {
    if (opt.method === 'POST') {
      expect(new Headers(opt.headers).get('X-CSRF-Token')).toBe('csrf')
      if (url === path + '/preview') return Response.json(preview)
      writes++
      const data = JSON.parse(String(opt.body))
      expect(data.preview).toBe(preview.digest)
      id = data.operation
      throw new Error('interrupted')
    }
    if (url === path + '/' + id && id) {
      reads++
      return Response.json({ operation: id, previous: null, preview })
    }
    if (reads) return Response.json({}, { status: 503 })
    return Response.json(desk)
  })
  const first = page()
  const submit = await inspect()
  fireEvent.click(submit)
  fireEvent.click(submit)
  expect(await screen.findByText(/提交结果待核/)).toBeVisible()
  expect(sessionStorage.getItem(path + '.pending.a')).toBe(id)
  first.unmount()
  page()
  expect(await screen.findByText('待核批次号 · ' + id)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '查回批次' }))
  expect(await screen.findByText(/最新来源和批次暂时/)).toBeVisible()
  expect(screen.getByText('暂存回执 · ' + id)).toBeVisible()
  expect(screen.getByText(/ABSENT ·/)).toBeVisible()
  expect(screen.getByLabelText('批次号')).toHaveValue(id)
  expect(writes).toBe(1)
  expect(reads).toBe(1)
  expect(sessionStorage.length).toBe(0)
})

it('同岗失去一项委托，刷新仍可查公共来源，已撤范围的明细和提交入口消失', async () => {
  let allowed = true
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === path + '/preview') return Response.json(preview)
    return Response.json(
      allowed
        ? desk
        : {
            operation: null,
            resolved: {},
            recent: [],
            sources: [
              {
                ...source,
                title: null,
                scope: 'public',
                context: 'f'.repeat(64),
                permission: '1'.repeat(64),
              },
            ],
          },
    )
  })
  const { client } = page()
  await inspect()
  allowed = false
  await client.refetchQueries()
  await waitFor(() => expect(screen.queryByText(/同名候选.*IS.BANK_OPERATING_INCOME/)).toBeNull())
  expect(screen.queryByText(/临时受托范围/)).toBeNull()
  expect(screen.queryByRole('button', { name: '确认暂存并保留异常' })).toBeNull()
})

it('按原号查到更正进度，原异常保留并链接续办回执，不能重复办理', async () => {
  const op = crypto.randomUUID()
  const child = crypto.randomUUID()
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    expect(init.method).toBe('GET')
    if (url === path + '/' + op) return Response.json({ operation: op, previous: null, preview })
    if (url === path + '?operation=' + op)
      return Response.json({ ...desk, operation: op, resolved: { ABSENT: child } })
    return Response.json(desk)
  })
  vi.stubGlobal('fetch', fetcher)
  page()
  fireEvent.change(screen.getByLabelText('批次号'), { target: { value: op } })
  fireEvent.click(screen.getByRole('button', { name: '查回批次' }))
  expect(await screen.findByText('查续办回执 · ' + child)).toBeVisible()
  expect(screen.getByText(/ABSENT ·/)).toBeVisible()
  expect(screen.getByText('目前待处理 0 项。')).toBeVisible()
  expect(screen.queryByLabelText('改正后的来源代码')).toBeNull()
  expect(screen.queryByText('只按获准原文重查异常行')).toBeNull()
})

it('纠正为已有条目须确认原批次，保留异常与凭证且不重新导入', async () => {
  const first = crypto.randomUUID(),
    accepted = crypto.randomUUID()
  const changed = {
    ...preview,
    rows: [
      {
        ...preview.rows[0],
        replaces: 'ABSENT',
        code: 'IS.REVENUE',
        status: 'linked',
        original: accepted,
      },
    ],
  }
  let count = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === path + '/' + first)
      return Response.json({ operation: first, previous: null, preview })
    if (url === path + '/preview') return Response.json(changed)
    if (init.method === 'POST') {
      count++
      const body = JSON.parse(String(init.body))
      expect(body.selection).toEqual({
        permission: source.permission,
        previous: first,
        lines: [{ code: 'IS.REVENUE', replaces: 'ABSENT' }],
      })
      return Response.json({ operation: body.operation, previous: first, preview: changed })
    }
    return Response.json({
      ...desk,
      operation: new URL(url, 'http://localhost').searchParams.get('operation'),
    })
  })
  page()
  fireEvent.change(screen.getByLabelText('批次号'), { target: { value: first } })
  fireEvent.click(screen.getByRole('button', { name: '查回批次' }))
  fireEvent.change(await screen.findByLabelText('改正后的来源代码'), {
    target: { value: 'IS.REVENUE' },
  })
  fireEvent.click(screen.getByRole('button', { name: '预览差异' }))
  expect(await screen.findByText('查原批次 · ' + accepted)).toBeVisible()
  expect(screen.getByText('沿用已收条目，仅记录本次核对')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '确认暂存并保留异常' }))
  expect(await screen.findByText(/暂存回执 ·/)).toBeVisible()
  expect(screen.getByRole('button', { name: '接续批次 · ' + first })).toBeVisible()
  expect(count).toBe(1)
})
