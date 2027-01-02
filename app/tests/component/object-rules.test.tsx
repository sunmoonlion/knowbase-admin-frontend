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

function correctedCandidate() {
  const current = {
    operation: crypto.randomUUID(),
    identity: crypto.randomUUID(),
    label: '同名站',
    edition: source.edition,
    identifier: 'R-19',
    namespace: 'station',
    reliable: true,
    since: '2026-01-01T00:00:00+08:00',
    precision: 'day',
    ending: 'ongoing',
    until: null,
  }
  const {
    edition,
    identifier,
    namespace,
    reliable,
    identity,
    operation,
    label,
    since,
    precision,
    ending,
    until,
  } = current
  const row = {
    candidate: crypto.randomUUID(),
    revision: 2,
    entity: 'operator',
    version: 2,
    edition,
    status: 'approved',
    identifier,
    namespace,
    reliable,
  }
  const claim = { label, since, precision, ending, until, basis: null }
  const event = {
    operation,
    revision: 2,
    identity,
    proposal: crypto.randomUUID(),
    recorded: draft.recorded,
    action: 'approve',
    reason: '核实版本',
    claim,
  }
  const item = {
    ...row,
    rule: id,
    active: true,
    zone: 'Asia/Shanghai',
    digest: 'a'.repeat(64),
    own: false,
    conflict: false,
    matched: identity,
    source: {
      material: source.material,
      channel: 'rail',
      publication: null,
      edition,
      version: 2,
      arrival: crypto.randomUUID(),
      field: 'issuer',
      kind: 'service',
      evidence: '运营公告',
      start: since,
      end: null,
      original: '公告1',
    },
    references: [current],
    history: [
      event,
      {
        ...event,
        revision: 1,
        operation: event.proposal,
        action: 'submit',
        proposal: null,
        identity: null,
      },
    ],
    impact: {
      kind: 'correct',
      current,
      links: [
        {
          ...{ since, until, ending, precision },
          assertion: crypto.randomUUID(),
          revision: 2,
          subject: identity,
          target: crypto.randomUUID(),
          caption: '运营线路',
          zone: 'Asia/Tokyo',
          predicate: 'operates',
          basis: 2,
          pending: 0,
          state: 'active',
        },
      ],
      names: [],
      references: [crypto.randomUUID()],
      digest: '3'.repeat(64),
    },
  }
  return { row, item }
}

it('更正前核对原认定、受影响关系和期间，丢失回包后只读原号且保留回执', async () => {
  const { row, item } = correctedCandidate()
  const posted: Record<string, string>[] = []
  let reads = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === root) return Response.json([grant])
    if (url === path) return Response.json(view)
    if (url === identities && init?.method === 'POST') {
      posted.push(JSON.parse(String(init.body)))
      throw Error('offline')
    }
    if (url.startsWith(identities + '?'))
      return reads ? new Response(null, { status: 503 }) : Response.json({ ...offer, items: [row] })
    if (url === identities + '/' + row.candidate) return Response.json(item)
    if (posted[0] && url === root + '/identity-receipts/' + posted[0].operation) {
      reads++
      return Response.json({
        operation: posted[0].operation,
        candidate: row.candidate,
        action: 'submit',
        domain: grant.domain,
        rule: id,
        identity: item.matched,
        revision: 3,
        recorded: draft.recorded,
        coverage: null,
      })
    }
    return new Response(null, { status: 404 })
  })
  const ui = open()
  await click('身份核对')
  await click('比对证据')
  await click('更正名称或有效期')
  expect(screen.queryByLabelText('拟关联对象')).toBeNull()
  fireEvent.change(screen.getByLabelText('证据所载名称'), { target: { value: '东山站' } })
  expect(screen.getByLabelText('开始时间（含时区）')).toHaveValue(item.impact.current.since)
  await click('预览更正')
  expect(posted).toHaveLength(0)
  expect(screen.getByText(/运营线路/)).toBeInTheDocument()
  expect(screen.getByText(item.impact.references[0])).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('办理理由'), { target: { value: '对照原版纠正录入错误' } })
  fireEvent.click(screen.getByLabelText('已核对本项依据、有效期和影响'))
  await click('确认提交复核')
  expect(await screen.findByText(/未能确定是否已保存/)).toBeVisible()
  expect(posted[0]).toMatchObject({
    action: 'submit',
    expected: 2,
    impact: item.impact.digest,
    digest: item.digest,
    claim: { label: '东山站', basis: item.impact.current.operation },
  })
  ui.unmount()
  open()
  await click('身份核对')
  await click('按原号查回')
  expect(await screen.findByText(/已查到回执/)).toBeVisible()
  expect(await screen.findByText(posted[0].operation)).toBeVisible()
  expect([posted.length, reads]).toEqual([1, 1])
})

it('换码先核对原对象，失权不准提交，重新核对后只用选定认定和最新摘要', async () => {
  const { row, item } = correctedCandidate()
  const { current } = item.impact
  const { identity, label, identifier, namespace } = current
  const candidate = {
    ...row,
    edition: crypto.randomUUID(),
    status: 'pending',
    revision: 0,
    identifier: 'R-29',
  }
  const detail = {
    ...item,
    ...candidate,
    matched: null,
    references: [],
    history: [],
    source: { ...item.source, edition: candidate.edition },
    impact: undefined,
  }
  const selection = {
    ...detail,
    digest: 'b'.repeat(64),
    impact: { ...item.impact, kind: 'attach' },
  }
  const posted: Record<string, unknown>[] = []
  let checks = 0
  const url = identities + '/' + candidate.candidate
  vi.stubGlobal('fetch', async (pathName: string, init?: RequestInit) => {
    if (pathName === root) return Response.json([grant])
    if (pathName === path) return Response.json(view)
    if (pathName === identities && init?.method === 'POST') {
      posted.push(JSON.parse(String(init.body)))
      return new Response(null, { status: 409 })
    }
    if (pathName.startsWith(identities + '?'))
      return Response.json({ ...offer, items: [candidate] })
    if (pathName === url) return Response.json(detail)
    if (pathName === root + '/transport/records?entity=operator')
      return Response.json({
        items: [
          {
            identity,
            label,
            identifier,
            namespace,
            entity: row.entity,
            updated: draft.recorded,
            revision: item.digest,
            relations: 1,
          },
        ],
        next_cursor: null,
      })
    if (pathName === url + '?identity=' + identity)
      return ++checks === 1 ? new Response(null, { status: 403 }) : Response.json(selection)
    return new Response(null, { status: 404 })
  })
  open()
  await click('身份核对')
  await click('比对证据')
  await click('提交复核')
  const edit = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })
  edit(screen.getByRole('combobox', { name: '拟关联对象' }), 'existing')
  edit(await screen.findByRole('combobox', { name: '已有对象' }), identity)
  edit(screen.getByLabelText('证据所载名称'), '东站')
  edit(screen.getByLabelText('开始时间（含时区）'), '2026-07-01T00:00:00+08:00')
  await click('预览关联')
  expect(await screen.findByText(/无法读取当前范围/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '确认提交复核' })).toBeNull()
  expect(posted).toHaveLength(0)
  await click('重新查询')
  expect(await screen.findByText(current.operation)).toBeVisible()
  expect(screen.getByText(/运营线路/)).toBeVisible()
  edit(screen.getByLabelText('办理理由'), '按车站更名通告核准')
  fireEvent.click(screen.getByLabelText('已核对本项依据、有效期和影响'))
  await click('确认提交复核')
  expect(posted).toHaveLength(1)
  expect(posted[0]).toMatchObject({
    expected: 0,
    action: 'submit',
    impact: item.impact.digest,
    digest: selection.digest,
    claim: { label: '东站', basis: current.operation },
  })
  expect(posted[0]).not.toHaveProperty('identity')
})
