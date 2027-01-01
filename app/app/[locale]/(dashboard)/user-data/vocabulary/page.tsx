import { canPerform, rolesForPage } from '@/lib/staff-access'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { ImportPanel, MeaningPanel, VocabularyPanel, WorkPanel } from '@/features/user-data'
import { requireAnyRole } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('userData.vocabulary')
  return { title: t('title'), robots: { index: false, follow: false } }
}

// 词表维护（SDD 0044 第四节、0049 第二节）
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ revision?: string | string[]; node?: string; view?: string | string[] }>
}) {
  const { locale } = await params
  const { revision, node, view } = await searchParams
  const work = view === 'definitions' || view === 'mappings'
  const meanings = work || view === 'meanings' || view === 'imports'
  const session = await requireAnyRole(locale, rolesForPage('user-data-vocabulary'))
  const t = await getTranslations('userData.vocabulary')
  return (
    <div>
      <div className="admin-page-heading">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      <nav className="reference-actions mb-4">
        <a
          href="?"
          aria-current={!meanings ? 'page' : undefined}
          className={!meanings ? 'primary-button' : 'secondary-button'}
        >
          {t('typesAndClassification')}
        </a>
        <a
          href="?view=meanings"
          aria-current={meanings ? 'page' : undefined}
          className={meanings ? 'primary-button' : 'secondary-button'}
        >
          {t('meanings')}
        </a>
      </nav>
      {work ? (
        <WorkPanel
          actor={session.user.actor_id}
          csrfToken={session.csrf_token}
          mapping={view === 'mappings'}
        />
      ) : view === 'imports' ? (
        <ImportPanel actor={session.user.actor_id} csrfToken={session.csrf_token} />
      ) : meanings ? (
        <MeaningPanel actor={session.user.actor_id} />
      ) : (
        <VocabularyPanel
          editor={
            canPerform(session.user.roles, 'classification_overview')
              ? {
                  csrfToken: session.csrf_token,
                  actor: session.user.actor_id,
                  initialCode: typeof node === 'string' ? node : undefined,
                  revision: Array.isArray(revision) ? revision.join(',') : revision,
                }
              : null
          }
        />
      )}
    </div>
  )
}
