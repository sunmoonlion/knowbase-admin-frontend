import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { AccessDecision, InterventionEntry } from '@/components/admin/access-decision'
import { DisposalPanel } from '@/features/data-desk/ui/disposal'
import messages from '@/messages/zh-CN.json'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(location.search) }))

const id = crypto.randomUUID(),
  material = crypto.randomUUID(),
  other = crypto.randomUUID()
const user = { actor: 'operator', csrf: 'secret' },
  target = { id, revision: 2 }
const at = '2027-01-01T15:05:00Z'
const view = {
  case: id,
  material,
  revision: 2,
  record: null,
  record_revision: null,
  limits: [],
  special: null,
  retention: null,
  version: 2,
  versions: [1, 2].map((version) => ({
    version,
    size: 80,
    created: at,
    effects: ['purchase', 'frozen'],
  })),
  reason: 'rights',
  source: 'restriction_review',
  disclosure: false,
  preview: 'a'.repeat(64),
}
const api = '/api/admin/v1/user-data/disposals'
function open(mode = 'restrict') {
  const client = new QueryClient()
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>
        {mode === 'intake' ? (
          <>
            <AccessDecision mode="refer" target={{ ...user, ...target }} />
            <InterventionEntry target={{ ...user, ...target }} />
          </>
        ) : (
          <DisposalPanel
            user={user}
            duty={'knowbase.' + (mode === 'list' ? 'restrict' : mode)}
            target={mode === 'list' ? undefined : target}
          />
        )}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
function reply(data: unknown, status = 200) {
  return Response.json(data, { status })
}
async function choose(name: string, value: string) {
  fireEvent.change(await screen.findByLabelText(name), { target: { value } })
}
async function click(name: string) {
  const b = await screen.findByRole('button', { name })
  await waitFor(() => expect(b).toBeEnabled())
  fireEvent.click(b)
}
afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

it('转办中断后核对原事项和原号，不会重新发起', async () => {
  const writes: string[] = []
  let outcome: string | null = null
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      writes.push(JSON.parse(String(init.body)).operation)
      throw new TypeError('lost')
    }
    if (!writes.length) return reply(null)
    if (!path.includes('operation=' + writes[0])) return reply({}, 403)
    return reply({
      origin: id,
      case: other,
      revision: 2,
      at,
      reason: 'rights',
      outcome,
      operation: writes[0],
    })
  })
  open('intake')
  await click('转交使用限制复核')
  await choose('处置复核依据', 'rights')
  expect(screen.getByRole('combobox', { name: '核查依据' })).toHaveValue('')
  await click('提交处置复核')
  expect(await screen.findByText(/等待处置岗核对影响/)).toBeVisible()
  outcome = 'applied'
  await click('重新核对')
  expect(await screen.findByText(/限制已生效/)).toBeVisible()
  outcome = 'released'
  await click('重新核对')
  expect(await screen.findByText(/本次限制已解除/)).toBeVisible()
  expect(writes).toHaveLength(1)
})

it('处置按原号查回后最新状态 503 保留本人回执，权限失效时清空', async () => {
  const writes: Record<string, string>[] = []
  let code = 503
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      writes.push(JSON.parse(String(init.body)))
      throw new TypeError('lost')
    }
    if (path === api + '/' + id + '?revision=2') return reply(view)
    if (path === api + '/receipts/' + writes[0]?.operation)
      return reply({
        operation: writes[0].operation,
        case: id,
        record: writes[0].operation,
        next_case: other,
        at,
        revision: 1,
        action: 'reading',
        state: 'restricted',
        value: 'text',
        note: null,
        mandate: null,
        versions: [2],
      })
    return reply({}, code)
  })
  const page = open()
  await choose('处置动作', 'reading')
  await choose('限制范围', 'text')
  await choose('决定依据', 'rights')
  await click('确认按读法限制')
  expect(await screen.findByText(/未收到确认/)).toBeVisible()
  expect(writes).toEqual([
    {
      action: 'reading',
      value: 'text',
      reason: 'rights',
      operation: expect.any(String),
      preview: view.preview,
      revision: 2,
    },
  ])
  page.unmount()
  open('list')
  await click('查回处置记录')
  expect(await screen.findByText(/最新处置进度暂时不可用/)).toBeVisible()
  expect(screen.getByText('操作号 ' + writes[0].operation)).toBeVisible()
  expect(screen.getByText('后续事项 ' + other)).toBeVisible()
  code = 403
  await click('重查当前状态')
  expect(await screen.findByText(/当前岗位无法核对/)).toBeVisible()
  expect(screen.queryByText('后续事项 ' + other)).toBeNull()
  expect(writes).toHaveLength(1)
})

it('公开披露只能禁用或退回，依赖变更要重核', async () => {
  let changed = false
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      changed = true
      return reply({ code: 'dependency_changed' }, 409)
    }
    return reply({ ...view, disclosure: true, preview: (changed ? 'b' : 'a').repeat(64) })
  })
  open()
  await choose('处置动作', 'disable')
  expect(screen.queryByRole('option', { name: '按读法限制' })).toBeNull()
  expect(screen.queryByRole('option', { name: '按用途限制' })).toBeNull()
  await choose('决定依据', 'safety')
  await click('确认禁用整份资料')
  expect(await screen.findByText(/分派、处置或依赖已变化/)).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('button', { name: '确认禁用整份资料' })).toBeNull())
})

it('恢复只针对原决定，办完按处置号查看历史', async () => {
  const record = crypto.randomUUID()
  const release = { revision: 2, at, action: 'release', state: 'restored' }
  let posts = 0
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      posts++
      const data = JSON.parse(String(init.body))
      return reply({
        ...release,
        operation: data.operation,
        record,
        case: id,
        next_case: null,
        versions: [2],
        value: 'text',
        note: null,
        mandate: null,
      })
    }
    if (path === api + '/progress/' + record)
      return reply({
        record,
        revision: 2,
        state: 'restored',
        steps: [],
        updates: [release, { revision: 1, at, action: 'reading', state: 'restricted' }],
      })
    return reply({
      ...view,
      record,
      record_revision: 1,
      source: 'restore_review',
      limits: [{ record, facet: 'reading', value: 'text', versions: [2] }],
    })
  })
  open('restore_data')
  await choose('决定依据', 'resolved')
  expect(screen.queryByLabelText('处置动作')).toBeNull()
  await click('确认解除本次限制')
  expect(await screen.findByText(/修订 2 · 已恢复/)).toBeVisible()
  expect(screen.getByText(/修订 1 · 使用受限/)).toBeVisible()
  expect(posts).toBe(1)
})

it('重开处置链接只带回原操作号，查回不提交', async () => {
  const number = crypto.randomUUID()
  window.history.replaceState(null, '', '/?disposalOperation=' + number)
  const fetch = vi.fn(async () => reply({}, 403))
  vi.stubGlobal('fetch', fetch)
  open('list')
  expect(screen.getByLabelText('完整编号')).toHaveValue(number)
  await click('查回处置记录')
  expect(await screen.findByText(/当前岗位无法/)).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(api + '/receipts/' + number, expect.any(Object))
})

it('其他经办人的操作号不显示内容，也不提示重复查询', async () => {
  const number = crypto.randomUUID()
  window.history.replaceState(null, '', '/?disposalOperation=' + number)
  vi.stubGlobal('fetch', async () => reply({}, 404))
  open('list')
  await click('查回处置记录')
  expect(await screen.findByText(/未查到本人可核对的记录/)).toBeVisible()
  expect(screen.queryByText('操作号 ' + number)).toBeNull()
})

const until = new Date(Date.now() + 3_600_000).toISOString()
const application = {
  operation: crypto.randomUUID(),
  effect: 'erase',
  authority: 'case-100',
  until,
}
const pending = {
  ...view,
  source: 'special_review',
  reason: 'privacy',
  record: application.operation,
  record_revision: 1,
  versions: [{ ...view.versions[1], effects: ['processing_permission'] }],
  special: {
    plan: { version: 2, effect: 'erase', reasons: [] },
    application,
    approval: null,
    changed: false,
    remaining: [],
  },
}

it('独立审批可缩到解除关系，查回时只用审批原号，撤岗不再显示依据', async () => {
  const writes: Record<string, string>[] = []
  let status = 503
  vi.stubGlobal('fetch', async (url: string, opts: RequestInit) => {
    if (opts.method === 'POST') {
      writes.push(JSON.parse(String(opts.body)))
      throw new TypeError('lost')
    }
    if (url === api + '/' + id + '?revision=2') return reply(pending)
    if (url === api + '/receipts/' + writes[0]?.operation)
      return reply({
        operation: writes[0].operation,
        case: id,
        record: application.operation,
        next_case: other,
        at,
        revision: 2,
        action: 'approve',
        state: 'approved',
        value: null,
        versions: [2],
        note: null,
        mandate: { ...application, effect: 'release', operation: writes[0].operation },
      })
    return reply({}, status)
  })
  open('special_review')
  expect(await screen.findByText('case-100')).toBeVisible()
  expect(screen.queryByLabelText('处置动作')).toBeNull()
  expect(screen.queryByRole('button', { name: '确认执行获准处置' })).toBeNull()
  await choose('限制范围', 'release')
  await click('确认批准本次处置')
  expect(await screen.findByText(/未收到确认/)).toBeVisible()
  expect(writes).toEqual([
    {
      action: 'approve',
      revision: 2,
      application: application.operation,
      preview: view.preview,
      operation: expect.any(String),
      reason: 'narrowed',
      until,
      effect: 'release',
    },
  ])
  await click('查回处置记录')
  expect(await screen.findByText(/最新处置进度暂时不可用/)).toBeVisible()
  expect(screen.getByText('case-100')).toBeVisible()
  status = 403
  await click('重查当前状态')
  await waitFor(() => expect(screen.queryByText('case-100')).toBeNull())
  expect(writes).toHaveLength(1)
})

it.each([true, false])('执行锁定批准号，过期或依赖变化只准退回（过期 %s）', async (expired) => {
  const approval = { ...application, operation: crypto.randomUUID(), effect: 'release' }
  const writes: Record<string, string>[] = []
  let changed = true
  vi.stubGlobal('fetch', async (url: string, opts: RequestInit) => {
    if (opts.method === 'POST') {
      writes.push(JSON.parse(String(opts.body)))
      return reply({}, 409)
    }
    return reply({
      ...pending,
      record_revision: 2,
      source: 'erasure',
      preview: (changed ? 'b' : 'c').repeat(64),
      special: {
        ...pending.special,
        changed: changed && !expired,
        approval: expired && changed ? { ...approval, until: '2020-03-02T01:00:00Z' } : approval,
      },
    })
  })
  open('erase')
  expect(await screen.findByLabelText('退回依据')).toBeVisible()
  expect(screen.queryByRole('button', { name: '确认执行获准处置' })).toBeNull()
  changed = false
  await click('重查当前状态')
  const button = await screen.findByRole('button', { name: '确认执行获准处置' })
  expect(button).toBeDisabled()
  expect(screen.queryByLabelText('限制范围')).toBeNull()
  fireEvent.click(screen.getByRole('checkbox'))
  await click('确认执行获准处置')
  expect(await screen.findByText(/分派、处置或依赖已变化/)).toBeVisible()
  expect(writes).toEqual([
    {
      action: 'execute',
      approval: approval.operation,
      reason: 'confirmed',
      revision: 2,
      preview: 'c'.repeat(64),
      operation: expect.any(String),
    },
  ])
})

const held = {
  ...view,
  record: other,
  record_revision: 2,
  source: 'retention_review',
  reason: 'retention',
  retention: {
    origin: 'expire',
    due: at,
    next_review: at,
    can_proceed: false,
    plans: [
      { version: 1, effect: 'release', reasons: ['purchase'] },
      { version: 2, effect: 'review', reasons: ['processing'] },
    ],
    notes: [],
  },
}
it('保留复核沿原记录补证、改期，回包中断查回后状态失联仍保留凭据', async () => {
  const writes: Record<string, string>[] = []
  let code = 503
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') {
      writes.push(JSON.parse(String(init.body)))
      throw new TypeError('lost')
    }
    if (path === api + '/' + id + '?revision=2') return reply(held)
    const sent = writes[0]
    if (sent && path === api + '/receipts/' + sent.operation)
      return reply({
        case: id,
        record: other,
        operation: sent.operation,
        next_case: null,
        revision: 3,
        action: 'retain',
        state: 'held',
        at,
        versions: [1, 2],
        value: null,
        mandate: null,
        note: {
          operation: sent.operation,
          action: 'retain',
          at,
          reason: 'rights',
          reference: 'case-201',
          next_review: sent.next_review,
        },
      })
    if (code === 200)
      return reply({
        record: other,
        revision: 3,
        state: 'held',
        steps: [],
        updates: [
          { action: 'retain', at, revision: 3, state: 'held' },
          { action: 'expire', at, revision: 2, state: 'held' },
          { action: 'remove', at, revision: 1, state: 'recycled' },
        ],
      })
    return reply({}, code)
  })
  open('erase')
  expect(await screen.findByText('复核保留依据')).toBeVisible()
  expect(screen.queryByLabelText('处置动作')).toBeNull()
  expect(screen.queryByRole('option', { name: '提交获准处置' })).toBeNull()
  await choose('复核决定', 'retain')
  await choose('决定依据', 'rights')
  await choose('依据编号', 'case-201')
  await choose('下次复查时间（北京时间）', '2026-03-24T01:02')
  expect(screen.getByRole('button', { name: '确认继续保留' })).toBeDisabled()
  await choose('下次复查时间（北京时间）', '2099-12-31T08:45')
  await click('确认继续保留')
  expect(await screen.findByText(/未收到确认/)).toBeVisible()
  expect(writes).toEqual([
    {
      operation: expect.any(String),
      revision: 2,
      preview: view.preview,
      action: 'retain',
      reason: 'rights',
      reference: 'case-201',
      next_review: '2099-12-31T00:45:00.000Z',
    },
  ])
  await click('查回处置记录')
  expect(await screen.findByText(/最新处置进度暂时不可用/)).toBeVisible()
  expect(screen.getByText('case-201')).toBeVisible()
  code = 200
  await click('重查当前状态')
  expect(await screen.findByText(/修订 2 · 保留待核 · 到期复核/)).toBeVisible()
  code = 403
  await click('重查当前状态')
  await waitFor(() => expect(screen.queryByText('case-201')).toBeNull())
  expect(writes).toHaveLength(1)
})

it.each(['supplement', 'proceed'])(
  '复核只提交当前决定，不替责任端选择清除目标 %s',
  async (action) => {
    const writes: Record<string, string>[] = []
    vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
      if (init.method === 'POST') {
        writes.push(JSON.parse(String(init.body)))
        return reply({}, 409)
      }
      return reply({
        ...held,
        retention: {
          ...held.retention,
          can_proceed: true,
          plans: [held.retention.plans[0], { version: 2, effect: 'erase', reasons: [] }],
        },
      })
    })
    open('erase')
    await choose('复核决定', action)
    await choose('决定依据', 'retention')
    await choose('依据编号', 'file-901')
    const name = action === 'proceed' ? '提交获准处置' : '提交补证'
    if (action === 'proceed') {
      expect(screen.getByRole('button', { name })).toBeDisabled()
      fireEvent.click(screen.getByRole('checkbox'))
    }
    await click(name)
    expect(writes).toEqual([
      {
        action,
        operation: expect.any(String),
        reason: 'retention',
        reference: 'file-901',
        revision: 2,
        preview: view.preview,
      },
    ])
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.userData.disposal.changed)
  },
)
