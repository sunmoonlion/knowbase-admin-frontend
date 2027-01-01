import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'

import { MeaningPanel } from '@/features/user-data/ui/meaning-panel'
import messages from '@/messages/zh-CN.json'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(location.search),
}))
const ref = {
  application: 'knowbase',
  purpose: 'source_mapping',
  location: 'statements-1.合并利润表.营业收入',
  artifact_digest: 'd'.repeat(64),
}
const entry = {
  source: 'knowbase.account',
  revision: '2',
  concept: {
    kind: 'account',
    label: '营业收入',
    code: 'IS.REVENUE',
    aliases: [],
    attributes: { company_types: ['general'] },
  },
  uses: [
    { application: 'knowbase', purpose: 'source_mapping', stage: 'contract' },
    { application: 'knowbench', purpose: 'data_question', stage: 'planned' },
  ],
  references: [ref],
}
const result = {
  items: [entry],
  editions: ['uses-2'],
  edition: 'uses-2',
  release_id: 'foundation-2',
  release_digest: 'b'.repeat(64),
  index_digest: 'a'.repeat(64),
  previous_cursor: 'prev',
  next_cursor: 'next',
}
function page(query: string) {
  history.replaceState(null, '', '?view=meanings&' + query)
  HTMLElement.prototype.scrollIntoView = vi.fn()
  const client = new QueryClient()
  render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>
        <MeaningPanel actor="a" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
  return client
}
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  vi.unstubAllGlobals()
  push.mockReset()
  history.replaceState(null, '', '/')
})

it('按原条件恢复命中位置、分列契约与规划用途，权限失效即清掉明细', async () => {
  const calls: string[] = []
  let allowed = true
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    expect(options.method).toBe('GET')
    calls.push(path)
    return allowed ? Response.json(result) : Response.json({}, { status: 403 })
  })
  const client = page('code=IS.REVENUE&after=current&selected=knowbase.account/2/IS.REVENUE')
  expect(await screen.findByText(ref.location)).toBeVisible()
  expect(screen.getByRole('button', { name: /IS.REVENUE/ })).toHaveFocus()
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  expect(screen.getByText('KnowBench · 问数')).toBeVisible()
  expect(screen.getByRole('heading', { name: '已有契约' })).toBeVisible()
  expect(screen.getByRole('heading', { name: '规划用途' })).toBeVisible()
  expect(calls).toEqual(['/api/admin/v1/user-data/meanings?code=IS.REVENUE&after=current'])
  expect(screen.getByRole('link', { name: '上一页' })).toHaveAttribute(
    'href',
    '?view=meanings&code=IS.REVENUE&after=prev#results',
  )
  allowed = false
  await client.refetchQueries()
  expect(await screen.findByRole('alert')).toHaveTextContent('当前岗位无权')
  expect(screen.queryByText(ref.location)).toBeNull()
  expect(screen.queryByText(/IS.REVENUE/)).toBeNull()
})

it('换检索条件不携带旧位置，多选保持同一维度，异常契约可重查', async () => {
  let attempt = 0
  vi.stubGlobal('fetch', async () =>
    Response.json(++attempt === 1 ? { ...result, index_digest: 'wrong' } : result),
  )
  page('after=old&application=knowbase')
  expect(await screen.findByRole('alert')).toHaveTextContent('暂时无法核对')
  fireEvent.click(screen.getByRole('button', { name: '重查' }))
  fireEvent.click(await screen.findByRole('button', { name: /IS.REVENUE/ }))
  expect(new URLSearchParams(location.search).get('selected')).toBe('knowbase.account/2/IS.REVENUE')
  fireEvent.click(screen.getByLabelText('KnowBench'))
  fireEvent.change(screen.getByLabelText('槽位组'), { target: { value: 'core | fin' } })
  fireEvent.click(screen.getByRole('button', { name: '查找' }))
  const search = new URL(push.mock.calls[0][0], location.href).searchParams
  expect(search.getAll('application')).toEqual(['knowbase', 'knowbench'])
  expect(search.getAll('group')).toEqual(['core', 'fin'])
  expect(search.get('after')).toBeNull()
  expect(search.get('selected')).toBeNull()
})
