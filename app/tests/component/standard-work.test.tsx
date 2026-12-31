import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Standards } from '@/features/standards'
import { examples, type Comparison, type Draft } from '@/contracts/standards'

const row = crypto.randomUUID()
const session = {
  actor: crypto.randomUUID(),
  csrfToken: 'a'.repeat(32),
  maintainer: true,
  zh: true,
}
const source: Comparison = {
  field: {
    material: crypto.randomUUID(),
    name: '报表样本.pdf',
    version: 2,
    edition: 3,
    table_digest: 'd'.repeat(64),
    mapping: 'statements-1',
    results: [],
    raw: {
      id: row,
      number: 2,
      label: '本期营业收入',
      value: '121.000000',
      unit: '万元',
      currency: 'CNY',
      unit_verified: true,
      unit_source: 'row',
      mapping_issue: 'unmapped',
      period_end: '2025-03-31',
      duration: 'quarter',
      consolidation: 'consolidated',
      page: 1,
      row_no: 9,
      sheet: null,
      cell: null,
      statement_label: '合并利润表',
      label_parts: [],
    },
  },
  subject: 'sample',
  document: 'q1_report',
  disclosed: '2025-04-15',
  original_digest: '1'.repeat(64),
  processor: 'periodic-statements-5',
  proposal: null,
  other_sources: [],
  more: false,
  operands: [],
}
const draftId = crypto.randomUUID()
const account = { code: 'IS.REVENUE', name: '营业收入', unit: '元', revision: 2 }
const choices = {
  account_digest: '7'.repeat(64),
  account_revision: '2',
  targets: [account],
  can_draft: true,
  base: 'statements-1',
  inputs: [{ label: '本期营业收入', unit: '万元' }],
  revision: null,
}
const draft: Draft = {
  operation: draftId,
  draft: draftId,
  version: 1,
  kind: 'draft',
  base: choices.base,
  table_digest: source.field.table_digest,
  row,
  digest: '9'.repeat(64),
  rule: {
    account_revision: '2',
    account_digest: choices.account_digest,
    document: 'q1_report',
    statement: '合并利润表',
    subject: 'sample',
    start: '2025-03-31',
    until: null,
    scope: 'consolidated',
    except_on: [],
    inputs: choices.inputs,
    formula: 'copy',
    precision: 6,
    target: account.code,
    reason: '核对附注',
  },
}
const trial = {
  row,
  kind: 'trial',
  draft: draftId,
  version: 1,
  digest: draft.digest,
  passed: false,
  checks: Object.fromEntries(
    [...examples, 'history'].map((name) => [
      name,
      {
        old: null,
        old_issue: 'unmapped',
        new: null,
        issue: 'source',
        expected: '1',
        values: ['1'],
        rows: [2],
        passed: false,
      },
    ]),
  ),
}
const open = (maintainer = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Standards session={{ ...session, maintainer }} row={row} tab="fields" query="" />
    </QueryClientProvider>,
  )
const button = (name: string) => screen.findByRole('button', { name })

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('数据质量岗核对原件和表格版本，不请求维护岗数据', async () => {
  const request = vi.fn(async () => Response.json(source))
  vi.stubGlobal('fetch', request)
  open(false)
  expect(await screen.findByText(source.field.name)).toBeVisible()
  expect(screen.getByText(/资料版 2 · 表格版 3/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '保存草稿' })).toBeNull()
  expect(request).toHaveBeenCalledTimes(1)
})

it.each(['draft', 'trial'])(
  '%s 断线重开只查原操作，最新修订中断仍显示回执和操作号',
  async (kind) => {
    let op = '',
      sent = 0,
      lookups = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.endsWith('/fields/' + row)) return Response.json(source)
        if (url.endsWith('/choices/' + row))
          return lookups
            ? new Response('', { status: 503 })
            : Response.json({
                ...choices,
                revision: kind === 'draft' ? null : { current: draft, trial: null },
              })
        if (url.endsWith('/receipts/' + op)) {
          lookups++
          expect(init.method).toBe('GET')
          return Response.json(
            kind === 'draft' ? { ...draft, operation: op, draft: op } : { ...trial, operation: op },
          )
        }
        expect(url.endsWith('/' + kind + 's')).toBe(true)
        sent++
        op = JSON.parse(String(init.body)).operation
        throw new TypeError('lost')
      }),
    )
    const first = open()
    if (kind === 'draft') {
      await button('保存草稿')
      fireEvent.change(screen.getByLabelText(/共享科目/), { target: { value: account.code } })
      fireEvent.change(screen.getByLabelText(/口径及依据/), {
        target: { value: draft.rule.reason },
      })
    }
    fireEvent.submit((await button(kind === 'draft' ? '保存草稿' : '按本版试算')).closest('form')!)
    expect(await screen.findByText(/未能确定/)).toBeVisible()
    expect(sessionStorage.getItem('standard.work.' + session.actor + '.' + row)).toBe(op)
    first.unmount()
    open()
    fireEvent.click(await button('按原号查回'))
    expect(await screen.findByText(/最新草稿暂不可用/)).toBeVisible()
    expect(screen.getByText(op)).toBeVisible()
    expect(screen.getByText(kind === 'draft' ? /草稿已保存/ : /试算已记录/)).toBeVisible()
    expect(sent).toBe(1)
    expect(lookups).toBe(1)
    expect(sessionStorage.length).toBe(0)
  },
)

it('保存冲突保留本人意见，并列另一修订。撤岗后清除内容', async () => {
  let conflict = false
  let revoked = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/fields/' + row)) return Response.json(source)
      if (url.endsWith('/choices/' + row))
        return Response.json({
          ...choices,
          revision: conflict ? { current: draft, trial: null } : null,
        })
      conflict = true
      if (revoked) return Response.json({ code: 'forbidden' }, { status: 403 })
      return Response.json({ code: 'standard_changed' }, { status: 409 })
    }),
  )
  open()
  await button('保存草稿')
  fireEvent.change(screen.getByLabelText(/共享科目/), { target: { value: account.code } })
  fireEvent.change(screen.getByLabelText(/口径及依据/), { target: { value: '我的独立意见' } })
  fireEvent.click(await button('保存草稿'))
  expect(await screen.findByText('核对附注')).toBeVisible()
  expect(screen.getByLabelText(/口径及依据/)).toHaveValue('我的独立意见')
  fireEvent.click(await button('放弃本人输入，载入当前修订'))
  await waitFor(() => expect(screen.getByLabelText(/口径及依据/)).toHaveValue('核对附注'))
  revoked = true
  fireEvent.change(screen.getByLabelText(/口径及依据/), { target: { value: '另一次意见' } })
  fireEvent.click(await button('保存草稿'))
  expect(await screen.findByText(/当前岗位、权限或原行已不可用/)).toBeVisible()
  expect(screen.queryByLabelText(/口径及依据/)).toBeNull()
  expect(screen.queryByText(source.field.name)).toBeNull()
})
