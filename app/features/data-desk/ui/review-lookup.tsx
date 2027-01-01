'use client'

import type { Problem } from '../api/review'

const btn = 'min-h-10 rounded-md border px-4 text-sm disabled:opacity-50'
const field = 'mt-1 block min-h-10 w-full rounded-md border bg-background px-2'
export function ReviewNotice({ problem, zh }: { problem?: Problem; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const messages = {
    unknown: t(
      '结果待核。请查回原操作，勿重复提交。',
      'Check the existing receipt before continuing.',
    ),
    storage: t('不能保留操作号，尚未提交。', 'Cannot retain the receipt number. Nothing was sent.'),
    invalid: t('请按来源规则核对证据及缺项。', 'Check the missing terms and evidence.'),
    changed: t(
      '未通过复核。请从原待办重新核对来源、修订与领办人。',
      'Reopen this case to check the source, revision and assignment.',
    ),
    unavailable: t(
      '暂未查到可见回执，请保留原操作号。',
      'No visible receipt. Keep the original number.',
    ),
  }
  return problem && <p role="alert">{messages[problem]}</p>
}
export function ReviewLookup({
  zh,
  title,
  state: { pending, problem, busy, lookup },
}: {
  zh: boolean
  title: string
  state: {
    pending: string | null
    problem?: Problem
    busy: boolean
    lookup: (operation: string) => Promise<void> | undefined
  }
}) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  return (
    <details open={!!pending} className="min-w-0 text-sm">
      <summary className="min-h-9 cursor-pointer">{title}</summary>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          void lookup(String(new FormData(e.currentTarget).get('operation')).trim())
        }}
      >
        {pending && (
          <p className="wrap-anywhere">
            {t('结果待核，勿重交。操作号', 'Pending. Do not resubmit. Receipt')} {pending}
          </p>
        )}
        <ReviewNotice problem={problem} zh={zh} />
        <label>
          {t('操作号', 'Receipt')}
          <input
            className={field}
            name="operation"
            key={pending ?? ''}
            defaultValue={pending ?? ''}
            required
            readOnly={!!pending}
          />
        </label>
        <button className={btn} disabled={busy}>
          {t('查回原操作', 'Look up receipt')}
        </button>
      </form>
    </details>
  )
}
