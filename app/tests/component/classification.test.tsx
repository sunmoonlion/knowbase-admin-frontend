import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'

import { ClassificationPanel } from '@/features/user-data/ui/classification-panel'
import messages from '@/messages/zh-CN.json'

const base = '/api/admin/v1/user-data/classification'
const industry = {
  code: 'ind_0021',
  label: '银行',
  meaning: '银行服务',
  boundary: '不含证券',
  active: true,
  parent: null,
  mappings: [],
}
const current = {
  revision: 1,
  dimensions: [
    {
      code: 'market',
      label: '市场',
      applies_to: 'research',
      meaning: '报告覆盖的市场',
      operator: 'equal',
      required: false,
      active: true,
      when: null,
      disabled: [],
      choices: [{ code: 'cn', label: 'A股' }],
    },
  ],
  example: null,
  definition: { industries: [industry], specialties: [] },
  rights: [{ industry: '*', edit: true, publish: true }],
  unconfirmed: 0,
  sync: [],
  drafts: [],
}
function page(initialCode?: string) {
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={new QueryClient()}>
        <ClassificationPanel csrfToken="csrf" actor="test" initialCode={initialCode} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})
it('行业级仅能建议新行业，允许在本行业添加专业', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ ...current, rights: [{ industry: 'ind_0021', edit: true, publish: true }] }),
  )
  page()
  expect(await screen.findByRole('button', { name: '建议增补行业' })).toBeVisible()
  expect(screen.queryByRole('button', { name: '新增一级行业' })).toBeNull()
  expect(screen.queryByRole('button', { name: '编辑行业' })).toBeNull()
  expect(screen.queryByRole('button', { name: '编辑市场规则' })).toBeNull()
  click('银行')
  click('新增专业')
  expect(screen.getByLabelText('名称')).toHaveValue('')
})
it('发布失联，刷新后按原请求查回，不再提交', async () => {
  const writes: string[] = []
  let draft: Record<string, unknown> | undefined
  let published: Record<string, unknown> | undefined
  let recovered = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === base && recovered) return new Response(null, { status: 503 })
    if (url === base)
      return Response.json({ ...current, drafts: draft ? [{ ...draft, mine: true }] : [] })
    if (url === base + '/preview/' + draft?.operation)
      return Response.json({
        ...draft,
        previous: null,
        example: null,
        change: draft?.operation,
        digest: 'a'.repeat(64),
        impact: { research: 0, assigned: 0, requests: 0 },
      })
    if (url === base + '/receipts/' + published?.operation) {
      recovered = true
      return Response.json(published)
    }
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('csrf')
    writes.push(url)
    const body = JSON.parse(String(init.body))
    if (url === base + '/draft') {
      draft = {
        ...body,
        node: { ...body.node, code: 'ind_0412' },
        draft: body.operation,
        version: 1,
        suggestion: false,
      }
      return Response.json(draft)
    }
    expect(body).toEqual({
      operation: expect.any(String),
      change: draft?.operation,
      preview: 'a'.repeat(64),
    })
    published = {
      operation: body.operation,
      revision: 2,
      change: body.change,
      digest: 'b'.repeat(64),
      released_at: '2026-12-31T01:00:00Z',
    }
    throw new Error('offline')
  })
  const first = page()
  fireEvent.click(await screen.findByRole('button', { name: '新增一级行业' }))
  fill('名称', '设施运维')
  fill('含义', '设施的持续运行和维护服务')
  fill('适用边界', '不含设备生产')
  click('保存草稿')
  fireEvent.click(await screen.findByRole('button', { name: '预览变更' }))
  fireEvent.click(await screen.findByRole('button', { name: '确认发布' }))
  expect(await screen.findByText(/结果待核/)).toBeVisible()
  first.unmount()
  page()
  fireEvent.click(await screen.findByRole('button', { name: '查回本次结果' }))
  expect(await screen.findByText(/已发布第 2 版/)).toBeVisible()
  expect(await screen.findByText(messages.classification.readFailed)).toBeVisible()
  expect(screen.getByText(/已发布第 2 版/)).toHaveTextContent(String(published?.operation))
  expect(screen.queryByRole('button', { name: '预览变更' })).toBeNull()
  expect(writes).toEqual([base + '/draft', base + '/publish'])
})

it('治理岗增加可选值，只提交本次变动，保留既有编码', async () => {
  const changes: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', async (_input: unknown, init?: RequestInit) => {
    if (!init?.body) return Response.json(current)
    const body = JSON.parse(String(init.body))
    changes.push(body)
    return Response.json({
      ...body,
      draft: body.operation,
      version: 1,
      place_before: null,
      suggestion: false,
    })
  })
  page()
  fireEvent.click(await screen.findByText('市场 · 启用'))
  click('编辑市场规则')
  fill('增加选项', 'A股')
  expect(screen.getByRole('button', { name: '保存草稿' })).toBeDisabled()
  fill('增加选项', '测试样本')
  fireEvent.click(screen.getByRole('checkbox', { name: '确认资料时必填' }))
  click('保存草稿')
  expect(await screen.findByText(/已保存「市场」/)).toBeVisible()
  expect(changes).toEqual([
    expect.objectContaining({
      base: 1,
      version: 0,
      node: {
        kind: 'dimension',
        code: 'market',
        required: true,
        active: true,
        when: null,
        disabled: [],
        choices: [
          { code: 'cn', label: 'A股' },
          { code: expect.stringMatching(/^v_[a-f0-9]{32}$/), label: '测试样本' },
        ],
      },
    }),
  ])
})
it('按服务端试算展示同一份资料的组内和跨组判定', async () => {
  const other = { ...industry, code: 'ind_0022', label: '非银行金融' }
  const topic = { ...industry, code: 'spc_0001', industry: industry.code, label: '授信评估' }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      ...current,
      definition: { industries: [industry, other], specialties: [topic] },
      example: {
        groups: [
          { industry: industry.code, specialty: topic.code },
          { industry: other.code, specialty: null },
        ],
        results: [true, true, false],
      },
    }),
  )
  page()
  const sample = await screen.findByRole('region', { name: '同一份资料的归属试算' })
  expect(sample).toHaveTextContent('跨组条件 · 非银行金融 + 银行 / 授信评估 · 查不到')
})

it('同名专业按行业分树，返回分支与新增下级都保留上级和行业', async () => {
  const node = industry
  const insurance = { ...industry, code: 'ind_0022', label: '非银行金融' }
  const credit = { ...node, code: 'spc_0001', label: '授信', industry: industry.code }
  const child = { ...credit, code: 'spc_0002', label: '分析', parent: credit.code }
  const other = { ...credit, code: 'spc_0003', label: child.label, industry: insurance.code }
  const reads: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === base)
      return Response.json({
        ...current,
        definition: { industries: [industry, insurance], specialties: [other, child, credit] },
      })
    reads.push(url)
    return Response.json({
      revision: 1,
      code: child.code,
      history: [1],
      impact: { assigned: 4, methods: 2 },
    })
  })
  const first = page()
  const service = await screen.findByLabelText('专业分类')
  fireEvent.change(service, { target: { value: industry.code } })
  expect(screen.queryByRole('button', { name: '银行 / 授信 / 分析' })).toBeNull()
  click('展开 银行 / 授信')
  click('银行 / 授信 / 分析')
  expect(await screen.findByText('已归入的服务资料 · 4')).toBeVisible()
  expect(screen.getByText('已归入的方法版本 · 2')).toBeVisible()
  expect(screen.getByRole('link', { name: '第 1 版' })).toHaveAttribute(
    'href',
    '?revision=1&node=spc_0002',
  )
  click('返回分支')
  expect(screen.getByRole('button', { name: '银行 / 授信 / 分析' })).toHaveFocus()
  click('银行 / 授信 / 分析')
  click('新增下级')
  expect(screen.getByLabelText('上级')).toHaveValue(child.code)
  expect(screen.getByRole('heading', { name: /银行 \/ 授信 \/ 分析/ })).toBeVisible()
  expect(reads.every((u) => u === base + '/nodes/spc_0002?revision=1')).toBe(true)
  click(messages.classification.cancel)
  click('返回分支')
  expect(screen.getByLabelText('专业分类')).toHaveValue(industry.code)
  fill(messages.classification.search, '不存在')
  expect(screen.getByText(messages.classification.none)).toBeVisible()
  expect(screen.queryByText('已归入的服务资料 · 4')).toBeNull()
  first.unmount()
  page(child.code)
  await screen.findByText('已归入的服务资料 · 4')
  click('返回分支')
  expect(screen.getByRole('button', { name: '银行 / 授信 / 分析' })).toHaveFocus()
})
