import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ObjectDesk } from '@/features/objects'
import type { Desk, Receipt } from '@/contracts/object-rules'
import { filterNavigationByRoles } from '@/lib/navigation'

const staff = { zh: true, actor: crypto.randomUUID(), csrfToken: 'x'.repeat(32) }
const root = '/api/admin/v1/user-data/objects'
const grant = {
  domain: 'transport',
  assignment: crypto.randomUUID(),
  can_edit: true,
  can_review: true,
  can_publish: true,
}
const path = root + '/transport/rules'
const id = crypto.randomUUID()
const impact = {
  versions: 2,
  identified: 1,
  conflicting: 0,
  undated: 1,
  affected: 2,
  digest: '2'.repeat(64),
}
const draft: Receipt = {
  domain: 'transport',
  revision: 1,
  action: 'save',
  operation: id,
  proposal: id,
  recorded: '2027-01-01T11:00:00Z',
  reason: '同名承运商按业务登记号区分',
  impact,
  rule: {
    entities: [{ name: '承运商', code: 'carrier', meaning: null }],
    since: '2023-01-01T00:00:00Z',
    until: null,
    zone: 'Asia/Shanghai',
    identifiers: [],
    relations: [],
    attributes: [],
  },
}
const view: Desk = {
  ...grant,
  active: null,
  draft,
  revision: 1,
  previous: null,
  contributed: false,
  sources: [],
  references: [],
}
function open() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ObjectDesk staff={staff} />
    </QueryClientProvider>,
  )
}
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
async function approve() {
  await click('预览发布')
  fireEvent.change(await screen.findByLabelText('办理理由'), { target: { value: '核实全部来源' } })
  fireEvent.click(screen.getByLabelText('已核对来源、时段与影响范围'))
  await click('确认复核发布')
}

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('分派为空不加载规则，其他岗位看不到入口', async () => {
  let reads = 0
  vi.stubGlobal('fetch', async (path: string) => {
    expect(path).toBe(root)
    reads++
    return Response.json([])
  })
  open()
  expect(await screen.findByText('暂无获准管理的对象领域。')).toBeVisible()
  expect(reads).toBe(1)
  const menus = (r: string) => filterNavigationByRoles([r]).map((n) => n.path)
  expect(menus('knowbase.knowledge')).toContain('/user-data/objects')
  expect(menus('knowbase.intake')).not.toContain('/user-data/objects')
})

it.each([200, 503, 403])('复核失联只查本人原号，随后读取现状为 %d', async (status) => {
  let writes = 0,
    reads = 0,
    op = '',
    previews = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([grant])
    if (url === path + '/preview') {
      const input = JSON.parse(String(init.body))
      expect(input).toEqual({ assignment: grant.assignment, expected: 1, action: 'publish' })
      previews++
      return Response.json(impact)
    }
    if (init.method === 'POST') {
      writes++
      const body = JSON.parse(String(init.body))
      expect(body).toMatchObject({
        expected: 1,
        digest: impact.digest,
        reason: '核实全部来源',
        action: 'publish',
      })
      op = body.operation
      throw new TypeError('Lost response')
    }
    const receipt = {
      ...draft,
      action: 'publish',
      operation: op,
      revision: 2,
      reason: '核实全部来源',
    }
    if (url === path) {
      if (!reads) return Response.json(view)
      return status === 200
        ? Response.json({ ...view, active: receipt, draft: null, revision: 2 })
        : new Response(null, { status })
    }
    expect(url).toBe(root + '/receipts/' + op)
    reads++
    return Response.json(receipt)
  })
  const page = open()
  await approve()
  expect(await screen.findByText(/未能确定是否已保存/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '预览发布' })).toBeNull()
  page.unmount()
  open()
  await click('按原号查回')
  if (status === 403) {
    expect(await screen.findByText(/当前岗位、权限/)).toBeVisible()
    expect(screen.queryByText(op)).toBeNull()
    expect(screen.queryByText(draft.reason, { exact: false })).toBeNull()
  } else if (status === 503) {
    expect(await screen.findByText(/已查到回执/)).toBeVisible()
    expect(screen.getByText(op)).toBeVisible()
    expect(screen.queryByRole('button', { name: '预览发布' })).toBeNull()
  } else {
    expect(await screen.findByText(/已生效 · 复核发布 · 修订 2/)).toBeVisible()
    expect(screen.getByRole('heading', { name: /本人回执 · 复核发布 · 修订 2/ })).toBeVisible()
  }
  expect([writes, reads, previews]).toEqual([1, 1, 1])
})

it('来源预览失败保留输入，不能确认或重投', async () => {
  let writes = 0
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === root) return Response.json([grant])
    if (url === path) return Response.json({ ...view, contributed: true })
    expect(url).toBe(path + '/preview')
    writes++
    return Response.json({ code: 'invalid_input' }, { status: 422 })
  })
  open()
  await click('编辑规则')
  expect(screen.queryByRole('button', { name: '预览发布' })).toBeNull()
  fireEvent.change(screen.getByLabelText('显示名称'), { target: { value: '运输机构' } })
  await click('预览草稿')
  expect(await screen.findByText(/请核对代码/)).toBeVisible()
  expect(screen.getByDisplayValue('运输机构')).toBeVisible()
  expect(screen.queryByRole('button', { name: '确认保存草稿' })).toBeNull()
  expect(writes).toBe(1)
})

const identities = root + '/transport/identities'
const coverage = { registered: 1, examined: 0, stopped: 0, queued: 1 }
const source = {
  edition: crypto.randomUUID(),
  material: crypto.randomUUID(),
  version: 2,
  channel: 'rail',
  publication: 'service-2026',
  disclosed: '2026-05-18',
}
const offer = {
  rule: id,
  revision: 2,
  coverage: { ...coverage, registered: 0, queued: 0 },
  items: [],
  more: false,
  preview: { editions: [source], more: false, digest: impact.digest },
}

it.each([200, 403, 503])('身份核对超时保留批号，重开只查回，最新范围状态 %d', async (status) => {
  let op = '',
    writes = 0,
    lookups = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === root) return Response.json([grant])
    if (url === path) return Response.json(view)
    if (url === identities && init?.method === 'POST') {
      writes++
      const body = JSON.parse(String(init.body))
      expect(body).toMatchObject({
        action: 'scan',
        assignment: grant.assignment,
        rule: id,
        digest: impact.digest,
      })
      op = body.operation
      throw new TypeError('lost reply')
    }
    if (url.startsWith(identities + '?')) {
      if (!lookups) return Response.json(offer)
      return status === 200
        ? Response.json({ ...offer, coverage, preview: { ...offer.preview, editions: [] } })
        : new Response(null, { status })
    }
    expect(url).toBe(root + '/identity-receipts/' + op)
    lookups++
    return Response.json({
      domain: 'transport',
      operation: op,
      rule: id,
      recorded: draft.recorded,
      action: 'scan',
      coverage,
      candidate: null,
      identity: null,
      revision: null,
    })
  })
  const mounted = open()
  await click('身份核对')
  await click('核对既有版本')
  expect(await screen.findByText(/service-2026/)).toBeVisible()
  fireEvent.change(screen.getByLabelText('办理理由'), { target: { value: '核对来源登记' } })
  fireEvent.click(screen.getByLabelText('已核对本批版本及来源'))
  await click('确认登记')
  expect(await screen.findByText(/未能确定是否已保存/)).toBeVisible()
  mounted.unmount()
  open()
  await click('身份核对')
  await click('按原号查回')
  if (status === 403) {
    expect(await screen.findByText(/当前岗位、权限/)).toBeVisible()
    expect(screen.queryByText(op)).toBeNull()
  } else {
    if (status === 503) expect(await screen.findByText(/已查到回执/)).toBeVisible()
    else expect(await screen.findByText(/当前没有待登记版本/)).toBeVisible()
    expect(await screen.findByText(op)).toBeVisible()
  }
  expect([writes, lookups]).toEqual([1, 1])
})

it('对象治理分开空名录和待核关系，撤岗后不再显示来源', async () => {
  let lost = false
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === root) return Response.json([grant])
    if (url === path) return Response.json(view)
    if (lost) return Response.json({ code: 'forbidden' }, { status: 403 })
    if (url.startsWith(root + '/transport/records'))
      return Response.json({ items: [], next_cursor: null })
    return Response.json({ code: 'unexpected' }, { status: 404 })
  })
  open()
  await click('对象名录')
  expect(await screen.findByText('没有匹配的对象。')).toBeVisible()
  lost = true
  await click('关系与属性审核')
  expect(await screen.findByText('当前分派或证据已不可用。')).toBeVisible()
  expect(screen.queryByText('提出关系或属性')).not.toBeInTheDocument()
})
