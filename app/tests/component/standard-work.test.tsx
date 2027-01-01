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
const meaning = {
  version: crypto.randomUUID(),
  publication: crypto.randomUUID(),
  digest: '4'.repeat(64),
  role: crypto.randomUUID(),
  dimensions: [{ axis: crypto.randomUUID(), field: 'consolidation' as const, value: 'group' }],
}
const defined = {
  ...account,
  revision: 1,
  description: '合并报表列示的营业收入',
  applies: '一般企业',
  excludes: '银行和单体口径',
  pin: meaning,
  role: '报告主体',
  axes: ['报表范围'],
  since: '2024-01-01',
  until: null,
}
const choices = {
  account_digest: '7'.repeat(64),
  account_revision: '2',
  definitions: [defined],
  current: true,
  can_draft: true,
  base: 'statements-1',
  inputs: [{ label: '本期营业收入', unit: '万元' }],
  revision: null,
}
const draft: Draft = {
  operation: draftId,
  meaning,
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
        if (kind === 'draft') expect(JSON.parse(String(init.body)).meaning).toEqual(meaning)
        op = JSON.parse(String(init.body)).operation
        throw new TypeError('lost')
      }),
    )
    const first = open()
    if (kind === 'draft') {
      expect(await button('保存草稿')).toBeDisabled()
      fireEvent.change(screen.getByLabelText(/共享科目/), {
        target: { value: meaning.publication },
      })
      expect(screen.getByText('合并报表列示的营业收入')).toBeVisible()
      expect(screen.getByText(/报表范围 · 合并范围 = group/)).toBeVisible()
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
  fireEvent.change(screen.getByLabelText(/共享科目/), { target: { value: meaning.publication } })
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

const success = {
  ...trial,
  operation: crypto.randomUUID(),
  passed: true,
  checks: Object.fromEntries(
    Object.entries(trial.checks).map(([k, v]) => [
      k,
      { ...v, passed: true, new: '1210000', issue: null },
    ]),
  ),
}
it('含义修订已停用时能看原稿，不得按同名自动换版或提交试算', async () => {
  let writes = 0
  const replacement = {
    ...defined,
    revision: 2,
    pin: { ...meaning, publication: crypto.randomUUID(), version: crypto.randomUUID() },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/fields/' + row)) return Response.json(source)
      if (url.endsWith('/choices/' + row))
        return Response.json({
          ...choices,
          current: false,
          definitions: [replacement],
          revision: { current: draft, trial: success },
        })
      if (init.method === 'POST') writes++
      return new Response('', { status: 403 })
    }),
  )
  open()
  expect(await screen.findByText(/所选含义已失效/)).toBeVisible()
  expect(screen.getByLabelText(/共享科目/)).toHaveValue('')
  expect(screen.getByLabelText(/口径及依据/)).toHaveValue(draft.rule.reason)
  expect(screen.queryByText('按本版试算')).toBeNull()
  expect(screen.getByText(/第 1 版试算/)).toBeVisible()
  expect(screen.getByText(meaning.version)).toBeInTheDocument()
  expect(screen.queryByText('核对影响清单')).toBeNull()
  const button = screen.getByRole('button', { name: '保存草稿' })
  expect(button).toBeDisabled()
  fireEvent.submit(button.closest('form')!)
  expect(writes).toBe(0)
})

const scope = {
  draft: draftId,
  version: 1,
  digest: draft.digest,
  trial: success.operation,
  base: draft.base,
  scope: 'b'.repeat(64),
  items: [
    {
      material: source.field.material,
      subject: source.subject,
      name: source.field.name,
      version: 2,
      reading: 'table',
      edition: 3,
      original_digest: source.original_digest,
      table_digest: source.field.table_digest,
      disclosed: source.disclosed,
      periods: ['2025-03-31'],
    },
  ],
  review: null,
  total: 1,
  can_review: true,
  can_publish: false,
  clearance: 'eligible',
}
const review = (operation: string, accept = true) => ({
  kind: 'review',
  row,
  operation,
  draft: draftId,
  version: 1,
  base: draft.base,
  digest: draft.digest,
  scope: scope.scope,
  trial: success.operation,
  reason: '已核合并口径',
  accept,
  total: 1,
})
function reviewApi(mode: 'lost' | 'return' | 'changed' | 'denied' | 'unverified' | 'changedTrial') {
  const activity = { sent: 0, reads: 0, id: '', accepted: false }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/fields/' + row)) return Response.json(source)
      if (url.endsWith('/choices/' + row))
        return activity.reads
          ? new Response('', { status: 503 })
          : Response.json({
              ...choices,
              can_draft: false,
              revision: { current: draft, trial: success },
            })
      if (url.includes('/impact/'))
        return Response.json({
          ...scope,
          review: activity.accepted ? review(activity.id, false) : null,
          can_review: !activity.accepted && mode !== 'unverified',
          clearance: mode === 'unverified' ? 'unverified' : 'eligible',
          trial: mode === 'changedTrial' ? crypto.randomUUID() : scope.trial,
          scope: mode === 'changed' && activity.sent ? 'c'.repeat(64) : scope.scope,
        })
      if (url.endsWith('/receipts/' + activity.id)) {
        expect(init.method).toBe('GET')
        activity.reads++
        return Response.json(review(activity.id))
      }
      expect(url.endsWith('/reviews')).toBe(true)
      expect(init.method).toBe('POST')
      const body = JSON.parse(String(init.body))
      activity.id = body.operation
      activity.sent++
      expect(body).toMatchObject({
        draft: draftId,
        scope: scope.scope,
        trial: success.operation,
        version: 1,
        accept: mode !== 'return',
        reason: '已核合并口径',
      })
      if (mode === 'lost') throw new TypeError('lost')
      if (mode === 'changed') return Response.json({ code: 'standard_changed' }, { status: 409 })
      if (mode === 'denied') return Response.json({ code: 'forbidden' }, { status: 403 })
      activity.accepted = true
      return Response.json(review(activity.id, false))
    }),
  )
  return activity
}

async function decide(accept = true) {
  const check = await button('核对影响清单')
  expect(screen.getAllByText('含义修订与依据')).toHaveLength(1)
  fireEvent.click(check)
  const send = await button(accept ? '同意映射' : '退回修订')
  expect(send).toBeDisabled()
  fireEvent.change(screen.getByLabelText('复核依据'), { target: { value: '已核合并口径' } })
  fireEvent.click(screen.getByLabelText('已核对本版试算与全部影响范围'))
  fireEvent.click(send)
}

it('复核中断后重开只查原号，拿到回执后草稿断线仍保留依据', async () => {
  const activity = reviewApi('lost')
  const first = open()
  await decide()
  expect(await screen.findByText(/未能确定/)).toBeVisible()
  first.unmount()
  open()
  fireEvent.click(await button('按原号查回'))
  expect(await screen.findByText(/最新草稿暂不可用/)).toBeVisible()
  expect(screen.getByText(activity.id)).toBeVisible()
  expect(screen.getByText(/复核已同意/)).toBeVisible()
  expect(screen.getByText(/已核合并口径/)).toBeVisible()
  expect(activity).toMatchObject({ sent: 1, reads: 1 })
})

it.each(['return', 'denied', 'changed'] as const)('独立复核与拒绝后的范围 %s', async (mode) => {
  const activity = reviewApi(mode)
  open()
  await decide(mode !== 'return')
  if (mode === 'denied') {
    expect(await screen.findByText(/当前岗位、权限或原行已不可用/)).toBeVisible()
    expect(screen.queryByText(source.field.name)).toBeNull()
  } else if (mode === 'changed') {
    expect(await screen.findByText(/请核对当前修订/)).toBeVisible()
    expect(screen.queryByRole('button', { name: '同意映射' })).toBeNull()
  } else {
    expect(await screen.findByText(/已退回修订/)).toBeVisible()
    expect(screen.getByText(activity.id)).toBeVisible()
  }
  expect(activity.sent).toBe(1)
})
it.each(['unverified', 'changedTrial'] as const)('关联或试算待核时不能决定 %s', async (mode) => {
  const activity = reviewApi(mode)
  open()
  fireEvent.click(await button('核对影响清单'))
  expect(
    await screen.findByText(mode === 'unverified' ? /独立复核资格未核实/ : /试算或草稿已变更/),
  ).toBeVisible()
  expect(screen.queryByRole('button', { name: '同意映射' })).toBeNull()
  expect(activity.sent).toBe(0)
})

it('发布断线时重新进原行，按号查到规则版后刷新失败仍保留追踪入口', async () => {
  const verification = crypto.randomUUID()
  let operation = ''
  let sent = 0
  let reads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/fields/' + row)) return Response.json(source)
      if (url.endsWith('/choices/' + row))
        return reads
          ? new Response('', { status: 503 })
          : Response.json({
              ...choices,
              can_draft: false,
              revision: { current: draft, trial: success },
            })
      if (url.includes('/impact/'))
        return Response.json({
          ...scope,
          review: review(verification),
          can_review: false,
          can_publish: true,
        })
      if (url.endsWith('/receipts/' + operation) && operation) {
        reads++
        expect(init.method).toBe('GET')
        return Response.json({
          ...review(operation),
          kind: 'release',
          reason: '已核对变更',
          review: verification,
          revision: 'statements-1#' + operation,
        })
      }
      expect(url.endsWith('/releases')).toBe(true)
      expect(init.method).toBe('POST')
      sent++
      const body = JSON.parse(String(init.body))
      expect(body).toMatchObject({
        draft: draftId,
        trial: scope.trial,
        scope: scope.scope,
        review: verification,
      })
      operation = body.operation
      throw new TypeError('lost')
    }),
  )
  const screen1 = open()
  fireEvent.click(await button('核对影响清单'))
  const confirm = await button('发布并分批重算')
  expect(confirm).toBeDisabled()
  fireEvent.change(screen.getByLabelText('发布依据'), { target: { value: '已核对变更' } })
  fireEvent.click(screen.getByLabelText('已核对复核号、通过的试算与全部影响范围'))
  fireEvent.click(confirm)
  expect(await screen.findByText(/未能确定/)).toBeVisible()
  screen1.unmount()
  open()
  fireEvent.click(await button('按原号查回'))
  expect(await screen.findByText(/最新草稿暂不可用/)).toBeVisible()
  expect(screen.getByText(operation)).toBeVisible()
  expect(screen.getByText('statements-1#' + operation)).toBeVisible()
  expect(screen.getByRole('link', { name: '跟踪本次重算' })).toHaveAttribute(
    'href',
    '?tab=releases&publication=' + operation,
  )
  expect([sent, reads]).toEqual([1, 1])
})
