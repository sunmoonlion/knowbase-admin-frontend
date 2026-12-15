import { describe, expect, it } from 'vitest'
import { filterNavigationByRoles, findNavigationItem } from '@/lib/navigation'

describe('admin navigation', () => {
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
