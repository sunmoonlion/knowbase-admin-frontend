import { expect, it } from 'vitest'
import { merge, parseDesk, isAllowed, policy, type Area } from '@/features/data-desk/model/desk'

const uuid = (n: number) => '12345678-9abc-4def-8012-' + String(n).padStart(12, '0')
const received = '2026-12-15T05:12:00.123456Z'
function response(area: Area, ids: number[]) {
  const role = area === 'supply' ? 'knowfeed.collect_ops' : 'knowbase.intake'
  return parseDesk(area, {
    app: policy[area].app,
    policy: policy[area].version,
    assigned: [role],
    current: role,
    operator: uuid(77),
    nonce: 'a'.repeat(32),
    at: received,
    items: ids.map((n) => ({
      id: uuid(n),
      duty: role,
      label: '作业异常',
      kind: 'job',
      received_at: received,
      due_at: null,
      assigned: false,
      revision: 1,
      rank: 1,
      action: 'claim',
    })),
    count: ids.length,
    more: false,
    source_id: null,
    source_review: null,
    history: [],
    candidates: [],
    receipt: null,
    revision: null,
  })
}
it('keeps undelivered records and independent cursors when the other queue is unavailable', () => {
  const governance = response('governance', [1, 4, 8])
  const supply = response('supply', [2, 5])
  const a = merge({ governance, supply }, {}, 3)
  expect(a.visible.map((r) => r.id)).toEqual([1, 2, 4].map(uuid))
  expect(a.more).toBe(true)
  expect(a.after.governance?.id).toBe(uuid(4))
  expect(a.after.supply?.id).toBe(uuid(2))
  const b = merge({ governance: null, supply: response('supply', [5]) }, a.after, 3)
  expect(b.after.governance).toEqual(a.after.governance)
  expect(b.after.supply?.id).toBe(uuid(5))
  expect(b.visible.map((r) => r.id)).toEqual([uuid(5)])
})
it('respects microseconds and places undated cases after deadlines', () => {
  const governance = response('governance', [1, 4])
  const supply = response('supply', [2])
  governance.items[0].due_at = received
  supply.items[0].due_at = '2026-12-15T13:12:00.123455+08:00'
  expect(merge({ governance, supply }, {}, 3).visible.map((r) => r.id)).toEqual([2, 1, 4].map(uuid))
})
it('rejects mixed apps, stale policies, foreign duties and supervisor claims', () => {
  const supply = response('supply', [])
  expect(() => parseDesk('governance', supply)).toThrow()
  expect(() => parseDesk('supply', { ...supply, policy: 'old' })).toThrow()
  expect(() => parseDesk('supply', { ...supply, assigned: ['knowbase.intake'] })).toThrow()
  expect(isAllowed('governance', 'knowfeed.collect_ops', 'mine')).toBe(false)
  expect(isAllowed('supply', 'knowfeed.supervisor', 'available')).toBe(false)
  expect(isAllowed('supply', 'knowfeed.supervisor', 'supervise')).toBe(true)
})
