import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { ObjectDesk } from '@/features/objects'
import { requireAnyRole } from '@/lib/server/auth-session'
import { rolesForPage } from '@/lib/staff-access'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav')
  return { title: t('userDataObjects'), robots: { index: false, follow: false } }
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<React.JSX.Element> {
  const { locale } = await params
  const { user, csrf_token } = await requireAnyRole(locale, rolesForPage('user-data-objects'))
  const t = await getTranslations('nav')
  return (
    <div className="min-w-0 space-y-5">
      <h1 className="text-2xl font-semibold">{t('userDataObjects')}</h1>
      <ObjectDesk
        key={user.actor_id}
        staff={{ actor: user.actor_id, csrfToken: csrf_token, zh: locale === 'zh-CN' }}
      />
    </div>
  )
}
