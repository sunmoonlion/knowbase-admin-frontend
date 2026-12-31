import { rolesForPage } from './staff-access'
import {
  BookA,
  TableProperties,
  Gauge,
  BookOpen,
  HardDrive,
  ShieldBan,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export type AdminNavigationItem = {
  key: string
  path: string
  labelKey:
    | 'dashboard'
    | 'settings'
    | 'readingIndexes'
    | 'knowledgeDiagnostics'
    | 'userDataUsage'
    | 'userDataStandards'
    | 'userDataVocabulary'
    | 'userDataMaterials'
  icon: LucideIcon
  requiredRoles?: readonly string[]
  pinned?: boolean
}

export const adminNavigation: readonly AdminNavigationItem[] = [
  {
    key: 'dashboard',
    path: '/dashboard',
    labelKey: 'dashboard',
    icon: Gauge,
    pinned: true,
  },

  {
    key: 'reading-indexes',
    path: '/knowledge/reading-indexes',
    labelKey: 'readingIndexes',
    icon: BookOpen,
    requiredRoles: rolesForPage('reading-indexes'),
  },
  {
    key: 'knowledge-diagnostics',
    path: '/knowledge/diagnostics',
    labelKey: 'knowledgeDiagnostics',
    icon: Gauge,
    requiredRoles: rolesForPage('knowledge-diagnostics'),
  },
  // 用户资料：用量、词表、被禁用资料的处理（SDD 0044 第四节）
  {
    key: 'user-data-usage',
    path: '/user-data/usage',
    labelKey: 'userDataUsage',
    icon: HardDrive,
    requiredRoles: rolesForPage('user-data-usage'),
  },
  {
    key: 'user-data-standards',
    path: '/user-data/standards',
    labelKey: 'userDataStandards',
    icon: TableProperties,
    requiredRoles: rolesForPage('user-data-standards'),
  },
  {
    key: 'user-data-vocabulary',
    path: '/user-data/vocabulary',
    labelKey: 'userDataVocabulary',
    icon: BookA,
    requiredRoles: rolesForPage('user-data-vocabulary'),
  },
  {
    key: 'user-data-materials',
    path: '/user-data/materials',
    labelKey: 'userDataMaterials',
    icon: ShieldBan,
    requiredRoles: rolesForPage('user-data-materials'),
  },
  {
    key: 'settings',
    path: '/settings',
    labelKey: 'settings',
    icon: Settings,
  },
]

export function filterNavigationByRoles(
  roles: readonly string[],
  items: readonly AdminNavigationItem[] = adminNavigation,
) {
  const roleSet = new Set(roles.length === 1 ? roles : [])
  return items.filter(
    (item) => !item.requiredRoles || item.requiredRoles.some((role) => roleSet.has(role)),
  )
}

export function findNavigationItem(pathname: string) {
  const pathWithoutLocale = pathname.replace(/^\/(?:en|zh-CN)(?=\/|$)/, '') || '/'
  return adminNavigation.find(
    (item) =>
      pathWithoutLocale === item.path ||
      (item.path !== '/dashboard' && pathWithoutLocale.startsWith(`${item.path}/`)),
  )
}
