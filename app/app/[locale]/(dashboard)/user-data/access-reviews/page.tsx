import { rolesForPage } from '@/lib/staff-access'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { AccessPanel } from '@/features/user-data'
import { requireAnyRole } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('userData.accessReviews')
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  const session = await requireAnyRole(locale, rolesForPage('user-data-access-reviews'))
  const t = await getTranslations('userData.accessReviews')
  return (
    <div>
      <div className="admin-page-heading">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      <AccessPanel
        actor={session.user.actor_id}
        csrf={session.csrf_token}
        locale={locale}
        query={await searchParams}
      />
    </div>
  )
}
