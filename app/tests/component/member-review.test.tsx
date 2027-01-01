import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemberPanel } from '@/features/data-desk/ui/member-panel'

const at = '2026-12-29T00:00:00Z'
const id = crypto.randomUUID()
const material = crypto.randomUUID()
const actor = crypto.randomUUID()
const view = {
  case: id,
  revision: 2,
  publication: 'series',
  terms: { issuer: '气象中心' },
  policy: '1',
  digest: 'd'.repeat(64),
  mapping: null,
  last: null,
  sheet: 0,
  sheets: ['日均'],
  headers: ['气温', '站号', '单位'],
  rules: {
    measurement: {
      label: '一次观测',
      description: '按观测站核对',
      roles: { originator: '观测站' },
      publications: ['series'],
      number_scope: ['originator'],
      match: {},
    },
  },
  source: {
    delivery: crypto.randomUUID(),
    channel: 'archive',
    document: 'issue',
    evidence: 'observation register',
    name: '一月记录',
    digest: 'a'.repeat(64),
    received: at,
    fields: {},
    material,
    version: 1,
    facts: 0,
    references: 1,
    reads: 2,
  },
}

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

function show(client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemberPanel id={id} revision={2} actor={actor} csrf={'c'.repeat(32)} zh />
    </QueryClientProvider>,
  )
}

it.each(['accepted', 'pending', 'lost', 'revoked'])('同一核对号的表内事实 %s', async (mode) => {
  const pending = mode === 'pending'
  const stat = {
    total: 1,
    new: pending ? 0 : 1,
    same: 0,
    corrected: 0,
    omitted: 0,
    empty: 0,
    issues: pending ? { 'missing:originator': 1 } : {},
  }
  const snapshot = '1'.repeat(64)
  let commits = 0,
    reads = 0
  let operation = ''
  const result = () => ({
    ...stat,
    case: id,
    operation,
    at,
    revision: 3,
    sheet: 0,
    version: 1,
    policy: '1',
    material,
    kind: 'measurement',
    confirmed: !pending,
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (path.includes('/receipts/')) {
        expect(init.method).toBe('GET')
        expect(path.endsWith('/' + operation)).toBe(true)
        return Response.json(
          ++reads === 1 ? { ...result(), operation: crypto.randomUUID() } : result(),
        )
      }
      if (path.endsWith('/preview')) {
        const data = JSON.parse(String(init.body))
        expect(data.columns).toEqual(
          pending ? { value: 0, unit: 2 } : { value: 0, unit: 2, originator: 1 },
        )
        operation = data.operation
        return Response.json({
          ...stat,
          operation,
          case: id,
          revision: 2,
          offset: 0,
          preview: snapshot,
          rows: [
            {
              position: 6,
              terms: {},
              value: '17',
              unit: '℃',
              fact: null,
              number: null,
              issues: Object.keys(stat.issues),
              previous: null,
              previous_row: null,
              previous_value: null,
            },
          ],
        })
      }
      if (path.endsWith('/decide')) {
        expect(JSON.parse(String(init.body))).toMatchObject({
          operation,
          preview: snapshot,
          confirm: !pending,
        })
        commits++
        if (mode === 'revoked') return Response.json({ code: 'forbidden' }, { status: 403 })
        if (mode === 'lost') throw TypeError('lost')
        return Response.json(result())
      }
      return commits
        ? Response.json({ code: 'not_available' }, { status: 503 })
        : Response.json(view)
    }),
  )
  const page = show()
  await screen.findByText(/一月记录/)
  for (const [label, value] of [
    ['原值', '0'],
    ['单位', '2'],
    ['观测站', '1'],
    ['核对依据与理由', '对照原表'],
  ]) {
    if (label === '观测站' && pending) continue
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
  fireEvent.click(screen.getByText('逐行预览差异'))
  expect(await screen.findByText(/原行 6/)).toBeVisible()
  if (pending) expect(screen.queryByText('确认登记本表事实')).toBeNull()
  fireEvent.click(screen.getByText(pending ? '保留待核' : '确认登记本表事实'))
  if (mode === 'lost') {
    expect(await screen.findByText(/勿重复提交/)).toBeVisible()
    page.unmount()
    const client = new QueryClient()
    show(client)
    fireEvent.click(screen.getByText('查回原操作'))
    expect(await screen.findByText(/暂未查到/)).toBeVisible()
    fireEvent.click(screen.getByText('查回原操作'))
    await screen.findByText('已核准本表事实')
    await act(async () => {
      await expect(
        client.fetchQuery({
          queryKey: ['member', actor, id, 2, 0],
          retry: false,
          queryFn: async () => {
            const res = await fetch(
              '/api/admin/v1/user-data/members/cases/' + id + '?revision=2&sheet=0',
            )
            if (!res.ok) throw Error(String(res.status))
            return res.json()
          },
        }),
      ).rejects.toThrow('503')
    })
    expect(reads).toBe(2)
  }
  if (mode === 'revoked') {
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.queryByText('已核准本表事实')).toBeNull()
    expect(screen.queryByText(/一月记录/)).toBeNull()
    expect(screen.queryByText('逐行预览差异')).toBeNull()
  } else {
    expect(await screen.findByText(pending ? /原事项仍待核/ : /已核准本表事实/)).toBeVisible()
    expect(screen.getByText(new RegExp(operation))).toBeVisible()
  }
  expect(commits).toBe(1)
})
