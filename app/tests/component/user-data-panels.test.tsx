// 管理端看用户资料（features/user-data）：禁用、清除写明原因、只有 admin 有按钮。
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AccessDecision } from '@/components/admin/access-decision'
import { MaterialsPanel, AccessPanel, VocabularyPanel } from '@/features/user-data'
import messages from '@/messages/zh-CN.json'

const MATERIAL = {
  material_id: '1c1b81a8-433c-4e89-9917-98a0630af48e',
  owner: 'alice',
  name: '违规.pdf',
  content_origin: 'upload',
  license: 'self',
  doc_type: null,
  description_status: 'unconfirmed',
  vocab_version: 2,
  current_version: 1,
  created_at: '2026-10-29T08:00:00+00:00',
  deleted_at: null,
  disabled_at: null,
}

function json(body: unknown, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function page(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NextIntlClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('user data panels', () => {
  it.each([true, false])('按已发布规则查身份字段，只读并拒绝无修订的答复 %s', async (valid) => {
    const load = vi.fn(async () =>
      json({
        version: 2,
        descriptions: [],
        vocabulary: {
          version: 2,
          doc_classes: {},
          doc_types: {},
          editions: {},
          topics: {},
          classification_revision: 1,
          industries: [],
          specialties: [],
          languages: {},
          formats: {},
        },
        members: {
          source: 'knowbase.member',
          revision: '1',
          digest: 'a'.repeat(64),
          rules: {
            measurement: {
              label: '单次观测',
              description: '核实观测站和时点',
              publications: ['observation'],
              roles: { originator: '观测站' },
              number_scope: ['originator'],
              match: {},
            },
          },
        },
        publication: {
          source: 'knowbase.publication',
          revision: valid ? '2' : '',
          digest: '9'.repeat(64),
          rules: {
            observation: {
              label: '独立发布的观测',
              description: '按时点和口径比较',
              fields: ['observed_at', 'basis'],
              instants: ['observed_at'],
              calendar: [],
              relations: false,
            },
          },
        },
      }),
    )
    vi.stubGlobal('fetch', load)
    page(<VocabularyPanel editor={null} />)
    if (valid) {
      const panel = await screen.findByRole('region', { name: '知识身份规则' })
      fireEvent.click(screen.getByText(/独立发布的观测/, { selector: 'summary' }))
      expect(panel).toHaveTextContent('观测时点')
      expect(panel).toHaveTextContent('口径')
      expect(panel).toHaveTextContent('knowbase.publication')
      fireEvent.click(screen.getByText(/单次观测/))
      expect(panel).toHaveTextContent('knowbase.member')
      expect(panel).toHaveTextContent('观测站')
      expect(panel.querySelector('input,button')).toBeNull()
    } else expect(await screen.findByRole('alert')).toHaveTextContent('没取到词表')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('换设备只凭原号查已交回意见，拒绝错号和失权后的旧意见', async () => {
    const t = messages.userData.accessReviews
    const id = crypto.randomUUID(),
      operation = crypto.randomUUID()
    const answer = {
      operation,
      case: id,
      at: new Date().toISOString(),
      revision: 2,
      outcome: 'confirmed',
    }
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        expect(init.method).toBe('GET')
        if (url.endsWith('/access-reviews'))
          return json({ items: [], after: null, checked_at: answer.at })
        expect(url).toBe('/api/admin/v1/user-data/access-reviews/resolution?operation=' + operation)
        calls++
        if (calls === 1) return json({ ...answer, operation: crypto.randomUUID() })
        if (calls === 2) return json(answer)
        return json({}, calls === 3 ? 503 : 403)
      }),
    )
    page(<AccessPanel actor="staff" csrf="test" locale="zh-CN" />)
    fireEvent.change(screen.getByLabelText(t.operation), { target: { value: operation } })
    const check = () => fireEvent.click(screen.getByRole('button', { name: t.lookup }))
    check()
    await screen.findByRole('alert')
    expect(screen.queryByText(t.confirmed)).toBeNull()
    check()
    await screen.findByText(t.confirmed)
    check()
    await screen.findByText(t.unavailable)
    expect(screen.getByText(t.confirmed)).toBeVisible()
    check()
    await waitFor(() => expect(screen.queryByText(t.confirmed)).toBeNull())
    expect(calls).toBe(4)
  })
  it('用量仅列分派给我的版本，下一页拒绝时清空前页', async () => {
    const id = crypto.randomUUID()
    const endpoint = '/api/admin/v1/user-data/access-reviews'
    const now = new Date().toISOString()
    const route = vi.fn(async (url: string) =>
      url === endpoint
        ? json({
            items: [
              {
                case: id,
                revision: 2,
                origin: crypto.randomUUID(),
                reason: 'correction',
                received: now,
                beneficiary: 'personal',
                material: crypto.randomUUID(),
                version: 3,
                bytes_used: 1024 ** 2,
                quota_bytes: 1024 ** 3,
              },
            ],
            checked_at: now,
            after: id,
          })
        : json({}, 403),
    )
    vi.stubGlobal('fetch', route)
    page(<AccessPanel actor="auditor" csrf="test" locale="zh-CN" />)
    const link = await screen.findByRole('link', { name: '核查授权与使用' })
    expect(link.getAttribute('href')).toContain('case=' + id + '&revision=2')
    expect(screen.getByText(/1.0 MB/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '查看更多' }))
    await screen.findByRole('alert')
    expect(screen.queryByText(/1.0 MB/)).toBeNull()
    expect(route.mock.calls.map(([url]) => url)).toEqual([endpoint, endpoint + '?after=' + id])
  })

  it.each(['refer', 'resolve'] as const)(
    '核查 %s 断包后查原号，刷新中断保留回执，失权清空',
    async (mode) => {
      const id = crypto.randomUUID(),
        scope = { actor: crypto.randomUUID(), id, revision: 2, csrf: 'test' }
      const refer = mode === 'refer',
        t = messages.userData.accessReviews
      let reads = 0,
        writes = 0
      let receipt: { operation: string } | undefined
      const route = vi.fn(async (url: string, init: RequestInit) => {
        const read = init.method === 'GET'
        if (read && !receipt) return json(null)
        if (!read) {
          expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('test')
          writes++
          receipt = {
            ...JSON.parse(String(init.body)),
            case: refer ? crypto.randomUUID() : id,
            at: new Date().toISOString(),
            ...(refer ? { origin: id, outcome: null } : {}),
          }
          throw new Error('lost')
        }
        expect(url).toContain('operation=' + receipt!.operation)
        return ++reads === 1 ? json(receipt) : json({}, reads === 2 ? 503 : 403)
      })
      vi.stubGlobal('fetch', route)
      const component = () => page(<AccessDecision mode={mode} target={scope} />)
      const view = component()
      fireEvent.change(await screen.findByRole('combobox'), {
        target: { value: refer ? 'correction' : 'incomplete' },
      })
      const confirm = screen.getByRole('button', { name: refer ? t.submit : t.complete })
      fireEvent.click(confirm)
      fireEvent.click(confirm)
      const check = await screen.findByRole('button', { name: t.refresh })
      expect(screen.getByText(new RegExp(receipt!.operation))).toBeVisible()
      fireEvent.click(check)
      expect(await screen.findByText(t.unavailable)).toBeVisible()
      expect(screen.getByText(new RegExp(receipt!.operation))).toBeVisible()
      expect(screen.queryByRole('combobox')).toBeNull()
      view.unmount()
      component()
      expect(await screen.findByRole('alert')).toHaveTextContent(t.failed)
      expect(screen.queryByText(new RegExp(receipt!.operation))).toBeNull()
      expect(writes).toBe(1)
      expect(reads).toBe(3)
    },
  )
  it('授权、关联和查阅分别显示，切换条件不带前页，收到跨版内容拒绝整页', async () => {
    const t = messages.userData.accessReviews
    const id = crypto.randomUUID(),
      at = new Date().toISOString(),
      grant = crypto.randomUUID()
    const scope = {
      case: id,
      revision: 2,
      origin: crypto.randomUUID(),
      reason: 'correction',
      received: at,
      beneficiary: 'personal',
      material: crypto.randomUUID(),
      version: 3,
      bytes_used: 937,
      quota_bytes: 1024 ** 3,
    }
    const row = {
      id: grant,
      at,
      version: 3,
      app: 'knowfeed',
      purpose: 'processing',
      basis: 'processing',
      authorization: grant,
      task: null,
      call: null,
      revision: 1,
      allowed: 'table',
      operation: crypto.randomUUID(),
      rule: 'statement-test-2',
      renditions: [],
      transfer: 'unverified',
      current: 'ended',
      until: null,
      missing: false,
    }
    const route = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toContain('/' + id + '/lookup')
      expect(init.method).toBe('POST')
      const req = JSON.parse(String(init.body))
      if (req.match)
        expect(req).toEqual({ revision: 2, by: 'authorization', match: grant, after: null })
      const items = req.match
        ? [{ ...row, kind: 'binding', version: 2 }]
        : ['permission', 'binding', 'read', 'check'].map((kind) => ({
            ...row,
            kind,
            id: crypto.randomUUID(),
          }))
      return json({ scope, items, after: items.at(-1)?.id, checked_at: at })
    })
    vi.stubGlobal('fetch', route)
    page(
      <AccessPanel actor="staff" csrf="token" locale="zh-CN" query={{ case: id, revision: '2' }} />,
    )
    await screen.findByText(new RegExp('^' + t.binding))
    expect(screen.getByText(new RegExp(t.check))).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getAllByText(/statement-test-2/)).toHaveLength(4)
    fireEvent.change(screen.getByLabelText(t.by), { target: { value: 'authorization' } })
    fireEvent.change(screen.getByLabelText(t.key), { target: { value: grant } })
    fireEvent.click(screen.getByRole('button', { name: t.find }))
    await screen.findByRole('alert')
    expect(screen.queryByText(t.complete)).toBeNull()
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(route).toHaveBeenCalledTimes(2)
  })

  it('disables with a reason and the CSRF token', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init })
        if (url.includes('/deletions')) return json([])
        if (url.includes('/disable')) return new Response(null, { status: 204 })
        return json([MATERIAL])
      }),
    )
    vi.stubGlobal('confirm', () => true)
    page(<MaterialsPanel csrfToken={'c'.repeat(32)} canDispose />)
    fireEvent.click(await screen.findByRole('button', { name: '违规.pdf' }))
    expect(calls[0].url).toBe('/api/admin/v1/user-data/materials?disabled=true&limit=51&offset=0')
    const disable = await screen.findByRole('button', { name: '禁用' })
    expect(disable).toBeDisabled()
    fireEvent.change(screen.getByLabelText('原因（必填，最多 80 字）'), {
      target: { value: '违规内容' },
    })
    fireEvent.click(disable)
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/disable'))).toBe(true))
    const sent = calls.find((c) => c.url.endsWith('/disable'))
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ reason: '违规内容' })
    expect((sent?.init?.headers as Record<string, string>)['X-CSRF-Token']).toBe('c'.repeat(32))
  })

  it('operators see deletion lookup errors and no dispose buttons', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url.includes('/deletions') ? json({}, 503) : json([MATERIAL]))),
    )
    page(<MaterialsPanel csrfToken={'c'.repeat(32)} canDispose={false} />)
    fireEvent.click(await screen.findByRole('button', { name: '违规.pdf' }))
    expect(await screen.findByText('禁用、清除只有 admin 能做。')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '禁用' })).not.toBeInTheDocument()
  })
})
