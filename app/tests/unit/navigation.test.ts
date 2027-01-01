import { describe, expect, it } from 'vitest'
import { filterNavigationByRoles, findNavigationItem } from '@/lib/navigation'

describe('admin navigation', () => {
  it('limits the case review list to auditors and retires the account-wide page', () => {
    const path = '/user-data/access-reviews'
    expect(findNavigationItem('/zh-CN/user-data/usage')).toBeUndefined()
    expect(findNavigationItem('/en' + path)?.key).toBe('user-data-access-reviews')
    expect(filterNavigationByRoles(['knowbase.audit']).map((item) => item.path)).toContain(path)
    for (const job of ['knowbase.intake', 'knowbase.supervisor']) {
      expect(filterNavigationByRoles([job]).map((item) => item.path)).not.toContain(path)
    }
  })

  it('uses the same metadata for role filtering and locale-aware route matching', () => {
    for (const jobs of [[], ['admin'], ['operator'], ['admin', 'operator']]) {
      expect(filterNavigationByRoles(jobs).map((item) => item.key)).toEqual([
        'dashboard',
        'settings',
      ])
    }
    expect(findNavigationItem('/zh-CN/reference/details')).toBeUndefined()
    expect(findNavigationItem('/en/rich-reference')).toBeUndefined()
    expect(findNavigationItem('/en/settings')?.key).toBe('settings')
    expect(findNavigationItem('/zh-CN/knowledge/catalog')).toBeUndefined()
    expect(findNavigationItem('/zh-CN/knowledge/datasets')).toBeUndefined()
    expect(findNavigationItem('/zh-CN/user-data/materials')?.key).toBe('user-data-materials')
  })
})
