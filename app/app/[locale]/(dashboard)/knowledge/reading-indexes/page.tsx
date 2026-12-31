import { ReadingIndexes } from '@/features/data-desk'
import { getTranslations } from 'next-intl/server'
import { rolesForPage } from '@/lib/staff-access'
import { requireAnyRole } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations('ReadingIndexes')

  const session = await requireAnyRole(locale, rolesForPage('reading-indexes'))
  const actor = session.user.actor_id
  return (
    <div className="min-w-0 space-y-5">
      <div className="admin-page-heading">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>
      <ReadingIndexes key={actor} actor={actor} csrf={session.csrf_token} zh={locale === 'zh-CN'} />
    </div>
  )
}
