import { useTranslations } from 'next-intl'

import { PAGE_SIZE } from '../api/user-data'

export function PageControls({
  offset,
  count,
  onPage,
}: {
  offset: number
  count: number
  onPage(offset: number): void
}) {
  const t = useTranslations('userData.pages')
  if (!offset && count <= PAGE_SIZE) return null
  return (
    <div className="reference-actions">
      <button type="button" disabled={!offset} onClick={() => onPage(offset - PAGE_SIZE)}>
        {t('previous')}
      </button>
      <button
        type="button"
        disabled={count <= PAGE_SIZE}
        onClick={() => onPage(offset + PAGE_SIZE)}
      >
        {t('next')}
      </button>
    </div>
  )
}
