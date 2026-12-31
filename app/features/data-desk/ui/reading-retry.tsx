'use client'

import { useRef, useState } from 'react'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { randomUUID } from '@/lib/browser/random-uuid'

const root = '/api/admin/v1/user-data/quality'
const receipt = z.object({
  case: z.uuid(),
  revision: z.number().int(),
  operation: z.uuid(),
  failed: z.uuid(),
  queued: z.uuid(),
  version: z.number().int(),
  kind: z.enum(['text', 'pages', 'table']),
  rule: z.string(),
  at: z.iso.datetime({ offset: true }),
  status: z.enum(['queued', 'unconfirmed', 'withdrawn', 'ready', 'failed']),
})
type Case = {
  case: string
  revision: number
  operation: string
  kind: string
  rule: string
  version: number
}
type Props = { actor: string; zh: boolean; target?: Case & { csrf: string } }
const btn = 'min-h-11 rounded-md border px-3 disabled:opacity-50'
const field = 'block min-h-11 w-full rounded-md border bg-background px-2'

export function ReadingRetry({ actor, zh, target }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const key = 'reading-retry/' + actor
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [result, setResult] = useState<z.infer<typeof receipt>>()
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const names = {
    text: t('正文', 'Body'),
    pages: t('按页文字', 'Pages'),
    table: t('表格', 'Table'),
  }
  const status = {
    ready: t('读法已生成', 'Reading produced'),
    failed: t('加工失败', 'Processing failed'),
    unconfirmed: t('结果待核', 'Unconfirmed'),
    queued: t('已排队', 'Queued'),
    withdrawn: t('已撤回', 'Withdrawn'),
  }
  async function run(operation: string, form?: FormData) {
    if (lock.current || (pending && pending !== operation)) return
    if (!z.uuid().safeParse(operation).success) {
      setProblem(t('请填入完整的补做决定号。', 'Enter the full retry decision ID.'))
      return
    }
    lock.current = true
    setBusy(true)
    setProblem('')
    try {
      if (form && target) {
        try {
          const saved = sessionStorage.getItem(key)
          if (saved) {
            setPending(saved)
            return
          }
          sessionStorage.setItem(key, operation)
        } catch {
          setProblem(
            t('无法保留决定号，尚未提交。', 'Cannot save the decision ID. Nothing was submitted.'),
          )
          return
        }
        setPending(operation)
      }
      const data =
        form && target
          ? receipt.parse(
              await requestJson(root + '/cases/' + target.case + '/retry', {
                method: 'POST',
                csrfToken: target.csrf,
                body: {
                  operation,
                  revision: target.revision,
                  failed: target.operation,
                  version: target.version,
                  kind: target.kind,
                  rule: target.rule,
                  reason: form.get('reason'),
                  location: form.get('location'),
                },
              }),
            )
          : await readJson(receipt, root + '/retries/' + operation)
      if (
        data.operation !== operation ||
        (form &&
          target &&
          (data.case !== target.case ||
            data.failed !== target.operation ||
            data.kind !== target.kind ||
            data.rule !== target.rule ||
            data.revision !== target.revision + 1 ||
            data.version !== target.version))
      )
        throw new Error('Mismatched receipt')
      setResult(data)
      setPending(null)
      if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
    } catch (e) {
      const denied =
        (e instanceof ApiClientError || e instanceof AdminReadError) &&
        [401, 403, 404].includes(e.status ?? 0)
      if (denied) setResult(undefined)
      if (
        form &&
        e instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(e.status) &&
        e.problem.code !== 'unexpected_response'
      ) {
        setPending(null)
        if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
        setProblem(
          t(
            '未受理，请重新核对原失败项、领办和授权。',
            'Check the failed reading, assignment and authorization again.',
          ),
        )
      } else
        setProblem(
          t('结果待核，请按原决定号查回。', 'Check the existing decision ID for the result.'),
        )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const alert = problem && <p role="alert">{problem}</p>
  if (result)
    return (
      <section
        className="space-y-2 rounded-md border p-3 text-sm wrap-anywhere"
        aria-label={t('补做回执', 'Retry receipt')}
      >
        <p role="status">
          {t('补做已受理', 'Retry accepted')} · {names[result.kind]} · {status[result.status]}
        </p>
        <p>
          {t('事项', 'Case')} {result.case} · {t('内容版本', 'Version')} {result.version} ·{' '}
          {result.rule}
        </p>
        <p>
          {t('原失败操作号', 'Failed reading')} {result.failed}
        </p>
        <p>
          {t('补做决定号', 'Retry decision ID')} {result.operation}
        </p>
        <p>
          {t('补做加工号', 'New reading')} {result.queued}
        </p>
        {alert}
        <button className={btn} disabled={busy} onClick={() => void run(result.operation)}>
          {t('查看补做进度', 'Refresh progress')}
        </button>
        {!target && (
          <button
            className={btn}
            disabled={busy}
            onClick={() => {
              setResult(undefined)
              setProblem('')
            }}
          >
            {t('查另一笔', 'Look up another')}
          </button>
        )}
      </section>
    )
  if (pending || !target)
    return (
      <details open={!!pending} className="space-y-2 text-sm wrap-anywhere">
        <summary className="min-h-10 cursor-pointer">
          {t('查回读法补做', 'Look up reading retries')}
        </summary>
        {alert}
        <form
          className="max-w-lg space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run(String(new FormData(e.currentTarget).get('id')).trim())
          }}
        >
          <label>
            {t('补做决定号', 'Retry decision ID')}
            <input
              className={field}
              name="id"
              readOnly={!!pending}
              defaultValue={pending ?? ''}
              required
            />
          </label>
          <button disabled={busy} className={btn}>
            {t('查回补做回执', 'Look up retry')}
          </button>
        </form>
      </details>
    )
  return (
    <details className="space-y-3 border-t pt-3">
      <summary className="min-h-11 cursor-pointer">{t('补做读法', 'Retry reading')}</summary>
      <p>
        {t(
          '仅补做上列失败读法，沿用原版和原授权。费用为零，不重新采集。',
          'Retry only this failed reading on the original version and permission. No charge or new collection.',
        )}
      </p>
      <p>
        {t('原失败操作号', 'Failed reading')} {target.operation}
      </p>
      <form
        className="max-w-lg space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void run(randomUUID(), new FormData(e.currentTarget))
        }}
      >
        <label className="block">
          {t('证据位置', 'Evidence location')}
          <input className={field} name="location" required maxLength={240} />
        </label>
        <label className="block">
          {t('补做理由', 'Reason for retry')}
          <textarea className={field} name="reason" required maxLength={240} />
        </label>
        {alert}
        <button className={btn} disabled={busy}>
          {t('确认仅补做此项', 'Confirm retry of this reading')}
        </button>
      </form>
    </details>
  )
}
