import { Diagnostics } from '@/features/data-desk'
import { getTranslations } from 'next-intl/server'
import { rolesForPage } from '@/lib/staff-access'
import { requireAnyRole } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations('ReadingIndexes')

  await requireAnyRole(locale, rolesForPage('knowledge-diagnostics'))
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">{t('diagnostics')}</h1>
      <Diagnostics zh={locale === 'zh-CN'} />
    </div>
  )
}
