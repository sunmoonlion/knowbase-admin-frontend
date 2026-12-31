'use client'

import { useRef, useState } from 'react'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { problemLabel, sourceProblem } from '../model/desk'
import { randomUUID } from '@/lib/browser/random-uuid'

const root = '/api/admin/v1/user-data/quality'
const base = z.object({
  case: z.uuid(),
  revision: z.number().int(),
  operation: z.uuid(),
  version: z.number().int(),
  kind: z.enum(['text', 'pages', 'table']),
  rule: z.string(),
  at: z.iso.datetime({ offset: true }),
})
const inspected = base.strict().extend({
  source: z.uuid(),
  field: z.string().min(1),
  location: z.string().min(1),
})
const receipt = z.union([
  inspected
    .extend({
      target: z.enum(['upload', 'knowfeed']),
      handoff: z.uuid().nullable(),
      problem: sourceProblem,
    })
    .refine((r) => (r.target === 'knowfeed') === !!r.handoff),
  inspected.extend({
    candidate: z.uuid(),
    rendition: z.number().int().positive(),
  }),
  base.strict().extend({
    failed: z.uuid(),
    queued: z.uuid(),
    status: z.enum(['queued', 'unconfirmed', 'withdrawn', 'ready', 'failed']),
  }),
])
type Case = {
  retryable: boolean
  handoff: string | null
  return_to: 'upload' | 'knowfeed' | null
  fields: string[]
  snapshot: string
  candidate: { operation: string; rule: string; rendition: number } | null
  case: string
  revision: number
  operation: string
  kind: z.infer<typeof base>['kind']
  rule: string
  version: number
}
type Props = { actor: string; zh: boolean; target?: Case & { csrf: string } }
const btn = 'min-h-11 rounded-md border px-3 disabled:opacity-50'
const field = 'block min-h-11 w-full rounded-md border bg-background px-2'

export function ReadingDecision({ actor, zh, target }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const key = 'reading-decision/' + actor
  const candidate = target?.candidate
  const [sendBack, setSendBack] = useState(!!target?.return_to && !target.retryable)
  const action = sendBack ? 'return' : candidate ? 'accept' : 'retry'
  const back = t('退回来源', 'Return to source')
  const retry = t('补做读法', 'Retry reading')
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
      setProblem(t('请填入完整的质检决定号。', 'Enter the full decision ID.'))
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
              await requestJson(root + '/cases/' + target.case + '/' + action, {
                method: 'POST',
                csrfToken: target.csrf,
                body: {
                  operation,
                  revision: target.revision,
                  ...(candidate || sendBack
                    ? {
                        field: form.get('field'),
                        source: target.operation,
                        ...(candidate
                          ? { candidate: candidate.operation }
                          : { problem: form.get('problem') }),
                        snapshot: target.snapshot,
                      }
                    : {
                        failed: target.operation,
                        version: target.version,
                        kind: target.kind,
                        rule: target.rule,
                      }),
                  reason: form.get('reason'),
                  location: form.get('location'),
                },
              }),
            )
          : await readJson(receipt, root + '/decisions/' + operation)
      if (
        data.operation !== operation ||
        (form &&
          target &&
          (data.case !== target.case ||
            ('failed' in data
              ? action !== 'retry' || data.failed !== target.operation
              : data.source !== target.operation ||
                data.field !== form.get('field') ||
                data.location !== String(form.get('location')).trim() ||
                ('candidate' in data
                  ? !candidate ||
                    data.candidate !== candidate.operation ||
                    data.rendition !== candidate.rendition
                  : !sendBack ||
                    data.problem !== form.get('problem') ||
                    data.target !== target.return_to ||
                    data.handoff !== target.handoff)) ||
            data.kind !== target.kind ||
            data.rule !== (candidate?.rule ?? target.rule) ||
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
            '未受理，请重新核对原读法、领办和授权。',
            'Check the reading, assignment and authorization again.',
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
        aria-label={t('质检回执', 'Review receipt')}
      >
        <p role="status">
          {'failed' in result ? (
            <>
              {t('补做已受理', 'Retry accepted')} · {status[result.status]}
            </>
          ) : 'target' in result ? (
            result.target === 'upload' ? (
              t('已退回原批次，等待本人补件', 'Returned to the original batch for a supplement')
            ) : (
              t('已登记退回，等待供给岗核对', 'Return recorded for supply review')
            )
          ) : (
            t('本项已通过', 'Review passed')
          )}{' '}
          · {names[result.kind]}
        </p>
        <p>
          {t('事项', 'Case')} {result.case} · {t('内容版本', 'Version')} {result.version} ·{' '}
          {result.rule}
        </p>
        <p>
          {t('质检决定号', 'Decision ID')} {result.operation}
        </p>
        {'failed' in result ? (
          <>
            <p>
              {t('原失败操作号', 'Failed reading')} {result.failed}
            </p>
            <p>
              {t('补做加工号', 'New reading')} {result.queued}
            </p>
          </>
        ) : (
          <>
            <p>
              {t('原操作号', 'Original reading')} {result.source}
            </p>
            {'candidate' in result ? (
              <p>
                {t('通过的读法', 'Verified reading')} v{result.rendition} · {result.candidate}
              </p>
            ) : (
              <p>
                {problemLabel(result.problem, zh)} {result.handoff}
              </p>
            )}
            <p>
              {result.field} · {result.location}
            </p>
          </>
        )}
        {alert}
        <button className={btn} disabled={busy} onClick={() => void run(result.operation)}>
          {'failed' in result
            ? t('查看补做进度', 'Refresh progress')
            : t('重查决定', 'Check decision')}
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
          {t('查回质检决定', 'Find a review decision')}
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
            {t('质检决定号', 'Decision ID')}
            <input
              className={field}
              name="id"
              readOnly={!!pending}
              defaultValue={pending ?? ''}
              required
            />
          </label>
          <button disabled={busy} className={btn}>
            {t('查回质检回执', 'Look up decision')}
          </button>
        </form>
      </details>
    )
  return (
    <details className="space-y-3 border-t pt-3">
      <summary className="min-h-11 cursor-pointer">
        {candidate
          ? t('通过本项', 'Pass this check')
          : target.return_to
            ? target.retryable
              ? t('补做或退回来源', 'Retry or return to source')
              : back
            : retry}
      </summary>
      {target.return_to && target.retryable && (
        <label className="block max-w-lg">
          {t('质检处理', 'Review action')}
          <select
            className={field}
            value={action}
            disabled={busy}
            onChange={(e) => setSendBack(e.target.value === 'return')}
          >
            <option value="retry">{retry}</option>
            <option value="return">{back}</option>
          </select>
        </label>
      )}
      <p>
        {sendBack
          ? target.return_to === 'upload'
            ? t(
                '理由会交给本人。请仅说明该项需补证的内容。',
                'The owner will see your reason. Ask only for the missing evidence.',
              )
            : t(
                '将本项问题、位置和理由交给供给岗核对原交接，不重新采集或扣费。',
                'Send this issue, location and reason to the supply team. No new collection or charge.',
              )
          : candidate
            ? t(
                '仅关闭本项质检，保留原凭据。不发起新加工，不收费。',
                'Close only this review and retain the original evidence. No processing or charge.',
              )
            : t(
                '仅补做上列失败读法，沿用原版和原授权。费用为零，不重新采集。',
                'Retry only this failed reading on the original version and permission. No charge or new collection.',
              )}
      </p>
      <form
        key={action}
        className="max-w-lg space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void run(randomUUID(), new FormData(e.currentTarget))
        }}
      >
        {sendBack && (
          <label className="block">
            {t('来源问题', 'Source problem')}
            <select className={field} name="problem" required defaultValue="">
              <option value="">{t('请选择', 'Choose a problem')}</option>
              {sourceProblem.options.map((p) => (
                <option key={p} value={p}>
                  {problemLabel(p, zh)}
                </option>
              ))}
            </select>
          </label>
        )}
        {(candidate || sendBack) && (
          <label className="block">
            {t('核验字段', 'Field to verify')}
            <select
              className={field}
              name="field"
              required
              defaultValue={target.fields.length === 1 ? target.fields[0] : ''}
            >
              {target.fields.length > 1 && (
                <option value="">{t('请选择', 'Choose a field')}</option>
              )}
              {target.fields.map((code) => (
                <option key={code} value={code}>
                  {code === target.kind ? names[target.kind] : code}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          {t('证据位置', 'Evidence location')}
          <input className={field} name="location" required maxLength={240} />
        </label>
        <label className="block">
          {sendBack
            ? t('退回理由', 'Reason for return')
            : candidate
              ? t('通过理由', 'Reason for passing')
              : t('补做理由', 'Reason for retry')}
          <textarea className={field} name="reason" required maxLength={240} />
        </label>
        {alert}
        <button className={btn} disabled={busy}>
          {sendBack
            ? t('确认退回本项', 'Confirm return')
            : candidate
              ? t('确认通过本项', 'Confirm this check')
              : t('确认仅补做此项', 'Confirm retry of this reading')}
        </button>
      </form>
    </details>
  )
}
