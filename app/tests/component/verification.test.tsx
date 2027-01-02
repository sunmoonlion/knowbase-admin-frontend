import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Verification } from '@/features/user-data'
import type { Preview, Decision } from '@/contracts/verification'

const staff = { zh: true, actor: crypto.randomUUID(), csrfToken: 'x'.repeat(32) }
const key = { doc_type: 'law', purpose: 'test' } as const
const assignment = { ...key, label: '法律', can_edit: true, can_publish: true }
const draft: Decision = {
  ...key,
  operation: crypto.randomUUID(),
  proposal: crypto.randomUUID(),
  revision: 1,
  action: 'save',
  reason: '复核法规',
  impact: { materials: 2, methods: 1, pending: 3, digest: 'a'.repeat(64) },
  requirements: {
    modes: ['as_of'],
    default_seconds: 0,
    maximum_seconds: 60,
    groups: [{ sources: ['issuer'], combine: false }],
    changes: ['effective', 'expiry'],
    evidence: ['sequence'],
    allow_known: false,
  },
  decided_at: '2027-01-01T00:00:00Z',
}
draft.proposal = draft.operation
const view: Preview = {
  ...assignment,
  last: draft,
  revision: 1,
  active: null,
  contributed: false,
  impact: draft.impact,
}
const root = '/api/admin/v1/user-data/verification'
function open() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Verification staff={staff} />
    </QueryClientProvider>,
  )
}
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
async function approve() {
  await press('复核发布')
  fireEvent.change(screen.getByLabelText('办理理由'), { target: { value: '复核通过' } })
  fireEvent.click(screen.getByLabelText('已核对本次修订和影响范围'))
  await press('确认复核发布')
}
afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it.each([503, 403])('按原修订查回后最新读取 %d，保留有权查看的回执且不重发', async (status) => {
  let writes = 0,
    reads = 0,
    op = ''
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      expect(body).toMatchObject({
        ...key,
        action: 'publish',
        expected: 1,
        impact: draft.impact.digest,
      })
      expect(body).not.toHaveProperty('requirements')
      writes++
      op = body.operation
      throw new TypeError('lost')
    }
    if (url === root) return Response.json([assignment])
    if (url.startsWith(root + '/preview?'))
      return reads ? new Response(null, { status }) : Response.json(view)
    expect(url).toBe(root + '/receipts/' + op + '?expected=1')
    reads++
    return Response.json({
      ...draft,
      action: 'publish',
      operation: op,
      revision: 2,
      reason: '复核通过',
    })
  })
  const page = open()
  await approve()
  expect(await screen.findByText(/未能确定是否已保存/)).toBeVisible()
  page.unmount()
  open()
  await press('按原号查回')
  if (status === 403) {
    expect(await screen.findByText(/独立复核条件不符/)).toBeVisible()
    expect(screen.queryByText(draft.operation)).toBeNull()
    expect(screen.queryByText(op)).toBeNull()
  } else {
    expect(await screen.findByText(/已查到回执/)).toBeVisible()
    expect(within(screen.getByRole('status')).getByText(op)).toBeVisible()
  }
  expect([writes, reads, sessionStorage.length]).toEqual([1, 1, 0])
})

it('参与者不能复核，保存新的来源组后展示本次修订', async () => {
  let saved: Decision | undefined
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const request = JSON.parse(String(init.body))
      saved = {
        ...draft,
        requirements: request.requirements,
        revision: 2,
        operation: request.operation,
        proposal: request.operation,
      }
      return Response.json(saved)
    }
    return Response.json(
      url === root
        ? [assignment]
        : { ...view, contributed: true, last: saved ?? draft, revision: saved?.revision ?? 1 },
    )
  })
  open()
  expect(await screen.findByText(/参与拟稿人员/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '复核发布' })).toBeNull()
  await press('拟订要求')
  await press('加一组')
  fireEvent.change(screen.getByLabelText('来源组 2'), { target: { value: 'archive' } })
  fireEvent.click(screen.getByLabelText('已核对本次修订和影响范围'))
  fireEvent.change(screen.getByLabelText('办理理由'), { target: { value: draft.reason } })
  await press('确认保存草稿')
  expect(await screen.findByText('本人回执')).toBeVisible()
  expect(saved?.requirements.groups).toHaveLength(2)
  expect(await screen.findByText(/当前修订 2/)).toBeVisible()
})
