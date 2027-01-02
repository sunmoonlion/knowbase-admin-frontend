import { rolesForPage } from './staff-access'
import {
  BookA,
  Network,
  TableProperties,
  Gauge,
  BookOpen,
  ListChecks,
  Files,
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
    | 'userDataAccess'
    | 'userDataStandards'
    | 'userDataVocabulary'
    | 'userDataRecords'
    | 'userDataObjects'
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
  // 资料治理与按案核查
  {
    key: 'user-data-access-reviews',
    path: '/user-data/access-reviews',
    labelKey: 'userDataAccess',
    icon: ListChecks,
    requiredRoles: rolesForPage('user-data-access-reviews'),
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
    key: 'user-data-records',
    path: '/user-data/records',
    labelKey: 'userDataRecords',
    icon: Files,
    requiredRoles: rolesForPage('user-data-records'),
  },
  {
    key: 'user-data-objects',
    path: '/user-data/objects',
    labelKey: 'userDataObjects',
    icon: Network,
    requiredRoles: rolesForPage('user-data-objects'),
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
