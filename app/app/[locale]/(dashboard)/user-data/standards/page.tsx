import { z } from 'zod'
import { canPerform, rolesForPage } from '@/lib/staff-access'
import { requireAnyRole } from '@/lib/server/auth-session'
import { Standards } from '@/features/standards'

export const dynamic = 'force-dynamic'
export const revalidate = 0

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params }: Props) {
  return {
    title: (await params).locale === 'zh-CN' ? '标准化管理' : 'Standardization',
    robots: { index: false, follow: false },
  }
}

export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params
  const session = await requireAnyRole(locale, rolesForPage('user-data-standards'))
  const query = await searchParams
  const zh = locale === 'zh-CN'
  const maintainer = canPerform(session.user.roles, 'standard_rules')
  const invalid =
    (query.row !== undefined && !z.uuid().safeParse(query.row).success) ||
    (query.tab !== undefined &&
      (!maintainer || (query.tab !== 'rules' && query.tab !== 'releases'))) ||
    (query.tab === 'releases' && query.row !== undefined) ||
    (query.publication !== undefined &&
      (query.tab !== 'releases' || !z.uuid().safeParse(query.publication).success)) ||
    (query.offset !== undefined &&
      (typeof query.offset !== 'string' ||
        !/^\d{1,10}$/.test(query.offset) ||
        Number(query.offset) > 2147483647)) ||
    Object.values(query).some(Array.isArray)
  if (invalid)
    return (
      <p role="alert">
        {zh
          ? '原链接已失效，请从标准化管理重新进入。'
          : 'Reopen Standardization to review your access.'}
      </p>
    )
  const filters = new URLSearchParams()
  for (const [name, value] of Object.entries(query)) {
    if (typeof value === 'string' && value && name !== 'row' && name !== 'tab')
      filters.set(name, value)
  }
  const actor = session.user.actor_id
  return (
    <Standards
      key={JSON.stringify([actor, maintainer, query])}
      session={{ actor, maintainer, csrfToken: session.csrf_token, zh }}
      query={filters.toString()}
      row={typeof query.row === 'string' ? query.row : null}
      tab={query.tab === 'releases' ? 'releases' : query.tab === 'rules' ? 'rules' : 'fields'}
    />
  )
}
