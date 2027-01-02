import { canPerform, rolesForPage } from '@/lib/staff-access'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { RecordBrowser, Verification } from '@/features/user-data'
import { requireAnyRole } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('userData.records')
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<React.JSX.Element> {
  const { locale } = await params
  const session = await requireAnyRole(locale, rolesForPage('user-data-records'))
  const { roles, actor_id: actor } = session.user
  const csrfToken = session.csrf_token
  const t = await getTranslations('userData.records')
  return (
    <div>
      <div className="admin-page-heading">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        {canPerform(roles, 'find_records') && <p className="text-muted-foreground">{t('lead')}</p>}
      </div>
      {canPerform(roles, 'verification_keys') && (
        <Verification key={actor} staff={{ actor, csrfToken, zh: locale === 'zh-CN' }} />
      )}
      {canPerform(roles, 'find_records') && <RecordBrowser actor={actor} csrf={csrfToken} />}
    </div>
  )
}
