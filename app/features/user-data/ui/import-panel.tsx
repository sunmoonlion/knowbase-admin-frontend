'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useRef, useState, type FormEvent, type JSX } from 'react'
import {
  importDesk,
  importPreview,
  importReceipt,
  type Checked,
  type Origin,
  type ImportSelection,
  type ConfirmImport,
  type ImportReceipt,
} from '@/contracts/meanings'
import { requestJson, ApiClientError } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'
import { denied, useRecorded, type GovernanceSession } from '@/lib/api/use-recorded'

const path = '/api/admin/v1/user-data/meaning-imports'
const home = '?view=imports'

function Source({ source }: { source: Origin }): JSX.Element {
  const t = useTranslations('imports')
  const value = useTranslations('meanings.value')
  return (
    <div className="space-y-1">
      <p>
        {t(source.scope)} {source.title} · {value(source.purpose)} · {source.source} @{' '}
        {source.revision}
      </p>
      {source.valid_until && (
        <p>
          {t('until')} {source.valid_until}
        </p>
      )}
      <details>
        <summary className="cursor-pointer py-2">
          {t('basis')} · {source.release_id} / {source.edition}
        </summary>
        <p>SHA-256 · {source.material}</p>
        <p>
          {t('permission')} · {source.permission}
        </p>
      </details>
    </div>
  )
}

type Inspect = (input: ImportSelection) => void
function Rows({
  data,
  operation,
  resolved,
  inspect,
  lookup,
}: {
  data: Checked
  operation?: string
  resolved?: Record<string, string>
  inspect?: Inspect
  lookup: (id: string) => void
}): JSX.Element {
  const t = useTranslations('imports')
  const work = useTranslations('work')
  const [issues, filter] = useState(false)
  const held = data.rows.filter((r) => ['conflict', 'missing'].includes(r.status))
  const correction = (code: string): string | undefined =>
    resolved && Object.hasOwn(resolved, code) ? resolved[code] : undefined
  const pending = held.filter((r) => !correction(r.code))
  const rows = issues ? pending : data.rows
  const number = (status: Checked['rows'][number]['status']): number =>
    data.rows.filter((r) => r.status === status).length
  const permission = data.origin.permission
  function original(
    id: string | null | undefined,
    label: 'continued' | 'original',
  ): JSX.Element | null {
    return id ? (
      <button className="underline" onClick={() => lookup(id)}>
        {t(label)} · {id}
      </button>
    ) : null
  }
  return (
    <div className="space-y-3">
      <Source source={data.origin} />
      <p>
        {operation && t('atCheck')}{' '}
        {t('counts', {
          eligible: number('eligible'),
          duplicate: number('duplicate'),
          linked: number('linked'),
          held: held.length,
        })}
      </p>
      {operation && resolved && (
        <p>{t('remaining', { count: new Set(pending.map((r) => r.code)).size })}</p>
      )}
      {original(data.prior, 'original')}
      {pending.length > 0 && (
        <div className="reference-actions">
          <button
            className="secondary-button"
            aria-pressed={issues}
            onClick={() => filter(!issues)}
          >
            {t(issues ? 'all' : 'onlyIssues')}
          </button>
          {operation && inspect && (
            <button
              className="secondary-button"
              onClick={() => inspect({ permission, previous: operation })}
            >
              {t('resume')}
            </button>
          )}
        </div>
      )}
      <div className="grid gap-2 lg:grid-cols-2">
        {rows.map((r, i) => (
          <article key={i} className="min-w-0 space-y-2 rounded-lg border p-3">
            <h4 className="font-medium">
              {r.code} · {r.label ?? t('absent')}
            </h4>
            <p>{t(r.status)}</p>
            {operation && r.status === 'eligible' && (
              <a
                className="inline-block py-2 underline"
                href={
                  '?view=definitions&batch=' + operation + '&code=' + encodeURIComponent(r.code)
                }
              >
                {work('startDraft')}
              </a>
            )}
            {r.replaces && (
              <p>
                {t('was')} · {r.replaces}
              </p>
            )}
            {r.aliases.length > 0 && (
              <p>
                {t('aliases')} · {r.aliases.join(' · ')}
              </p>
            )}
            {r.similar.length > 0 && (
              <p>
                {t('similar')} · {r.similar.join(' · ')}
              </p>
            )}
            {r.digest && (
              <details>
                <summary className="cursor-pointer py-2">{t('compare')}</summary>
                <p>
                  {t('approved')} · {r.digest}
                </p>
                {r.received && (
                  <p>
                    {t('received')} · {r.received}
                  </p>
                )}
              </details>
            )}
            {original(r.original, 'original')}
            {original(correction(r.code), 'continued')}
            {operation && inspect && !correction(r.code) && r.status === 'missing' && (
              <form
                className="reference-actions items-end"
                onSubmit={(event) => {
                  event.preventDefault()
                  const code = String(new FormData(event.currentTarget).get('code')).trim()
                  inspect({ permission, previous: operation, lines: [{ code, replaces: r.code }] })
                }}
              >
                <label className="schema-field min-w-0">
                  {t('correct')}
                  <input name="code" required maxLength={160} />
                </label>
                <button className="secondary-button">{t('check')}</button>
              </form>
            )}
            {operation && inspect && !correction(r.code) && r.status === 'conflict' && (
              <button
                className="secondary-button"
                onClick={() =>
                  inspect({ permission, previous: operation, lines: [{ code: r.code }] })
                }
              >
                {t('recheck')}
              </button>
            )}
          </article>
        ))}
      </div>
    </div>
  )
}

export function ImportPanel(session: GovernanceSession): JSX.Element {
  const t = useTranslations('imports')
  const value = useTranslations('meanings.value')
  const action = useRecorded<ImportReceipt, ConfirmImport>(session, path, importReceipt)
  const id = action.receipt?.operation ?? null
  const desk = useQuery({
    queryKey: ['knowbase', 'meaning-imports', session.actor, id],
    queryFn: () =>
      readJson(
        importDesk.refine((value) => value.operation === id),
        path + (id ? '?operation=' + id : ''),
      ),
    gcTime: 0,
    retry: false,
  })
  const number = useSearchParams().get('operation')
  const [choice, select] = useState('')
  const [codes, enter] = useState('')
  const [checking, read] = useState(false)
  const [review, setReview] = useState<{ input: ImportSelection; data: Checked }>()
  const [error, report] = useState<'invalid' | 'unavailable' | 'denied' | 'changed'>()
  const lock = useRef(false)
  const { pending, receipt: saved } = action
  const parent = saved?.previous
  const busy = action.busy || checking
  const options = desk.data?.sources ?? []
  const source = options.find((s) => s.permission === choice)
  const current = options.find((s) => s.context === saved?.preview.origin.context)
  const lost =
    desk.isSuccess &&
    (review
      ? !options.some((s) => s.permission === review.input.permission)
      : saved
        ? !current
        : choice && !source)
  const blocked = lost || denied(desk.error) || error === 'denied' || action.failure === 'denied'

  function reset(): void {
    report(undefined)
    setReview(undefined)
  }
  async function inspect(input: ImportSelection): Promise<void> {
    if (busy || lock.current || blocked || pending) return
    lock.current = true
    reset()
    read(true)
    try {
      const data = importPreview.parse(
        await requestJson(path + '/preview', {
          method: 'POST',
          csrfToken: session.csrfToken,
          body: input,
        }),
      )
      if (data.origin.permission !== input.permission) throw new Error('wrong source')
      setReview({ input, data })
    } catch (e) {
      report(
        denied(e)
          ? 'denied'
          : e instanceof ApiClientError && e.status === 422
            ? 'invalid'
            : e instanceof ApiClientError && e.status === 409
              ? 'changed'
              : 'unavailable',
      )
    } finally {
      read(false)
      lock.current = false
    }
  }
  function preview(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault()
    const rows = String(new FormData(e.currentTarget).get('codes') ?? '').trim()
    const lines = rows
      ? rows
          .split(/\r?\n/)
          .filter((row) => row.trim())
          .map((row) => row.trim().split(/\s+/))
      : []
    if (!source || lines.some((line) => line.length > 2)) {
      report('invalid')
      return
    }
    void inspect({
      permission: source.permission,
      lines: lines.map(([code, digest]) => ({ code, digest })),
    })
  }
  async function lookup(id: string): Promise<void> {
    reset()
    await action.lookup(id)
  }
  async function confirm(): Promise<void> {
    if (!review || busy || !desk.isSuccess || blocked) return
    const { input, data } = review
    setReview(undefined)
    await action.send(
      { selection: input, preview: data.digest },
      (r) => r.preview.digest === data.digest,
    )
  }
  const failure = error ?? (review ? undefined : action.failure)
  return (
    <section className="reference-card text-sm wrap-anywhere" aria-label={t('title')}>
      <h2>{t('title')}</h2>
      <p>{t('notice')}</p>
      {blocked ? (
        <div role="alert">
          <p>{t('denied')}</p>
          <a href={home} className="secondary-button">
            {t('refresh')}
          </a>
        </div>
      ) : (
        <>
          {desk.isError && (
            <div role="alert" className="reference-actions">
              <p>{t('stale')}</p>
              <button className="secondary-button" onClick={() => desk.refetch()}>
                {t('refresh')}
              </button>
            </div>
          )}
          {failure && <p role="alert">{t(failure)}</p>}
          {busy && <p role="status">{t('busy')}</p>}
          <fieldset className="min-w-0 space-y-4" disabled={busy}>
            {pending ? (
              <div className="reference-actions">
                <p>
                  {t('pending')} · {pending}
                </p>
                <button className="primary-button" onClick={() => lookup(pending)}>
                  {t('lookup')}
                </button>
              </div>
            ) : (
              <>
                <form
                  key={saved?.operation ?? number}
                  className="reference-actions items-end"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void lookup(String(new FormData(event.currentTarget).get('operation')).trim())
                  }}
                >
                  <label className="schema-field min-w-0 grow">
                    {t('operation')}
                    <input
                      required
                      name="operation"
                      defaultValue={saved?.operation ?? number ?? ''}
                    />
                  </label>
                  <button className="secondary-button">{t('lookup')}</button>
                </form>
                {review ? (
                  <section className="space-y-3">
                    <h3 className="font-medium">{t('review')}</h3>
                    {review.input.previous && (
                      <p>
                        {t('from')} · {review.input.previous}
                      </p>
                    )}
                    <Rows data={review.data} lookup={lookup} />
                    <div className="reference-actions">
                      {!review.data.prior &&
                        review.data.rows.some((row) =>
                          review.input.previous
                            ? ['eligible', 'linked'].includes(row.status)
                            : row.status !== 'duplicate',
                        ) && (
                          <button
                            className="primary-button"
                            disabled={!desk.isSuccess}
                            onClick={confirm}
                          >
                            {t('confirm')}
                          </button>
                        )}
                      <button className="secondary-button" onClick={reset}>
                        {t('cancel')}
                      </button>
                    </div>
                  </section>
                ) : saved ? (
                  <section className="space-y-3">
                    <h3 className="font-medium">
                      {t('receipt')} · {saved.operation}
                    </h3>
                    {parent && (
                      <button className="underline" onClick={() => lookup(parent)}>
                        {t('from')} · {parent}
                      </button>
                    )}
                    <Rows
                      key={saved.operation}
                      data={saved.preview}
                      operation={saved.operation}
                      resolved={parent ? undefined : desk.data?.resolved}
                      inspect={
                        !parent && desk.isSuccess && current
                          ? (input) => inspect({ ...input, permission: current.permission })
                          : undefined
                      }
                      lookup={lookup}
                    />
                    <a className="secondary-button" href={home}>
                      {t('another')}
                    </a>
                  </section>
                ) : (
                  desk.isSuccess && (
                    <form onSubmit={preview} className="space-y-3">
                      <label className="schema-field block">
                        {t('source')}
                        <select
                          required
                          value={source?.permission ?? ''}
                          onChange={(e) => {
                            select(e.target.value)
                            enter('')
                            reset()
                          }}
                        >
                          <option value="">{t('choose')}</option>
                          {options.map((s) => (
                            <option value={s.permission} key={s.permission}>
                              {s.title ?? t(s.scope)} · {value(s.source.replaceAll('.', '_'))} @{' '}
                              {s.revision} · {value(s.purpose)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {source && <Source source={source} />}
                      <label className="schema-field block">
                        {t('codes')}
                        <textarea
                          name="codes"
                          value={codes}
                          onChange={(e) => enter(e.target.value)}
                          rows={4}
                          spellCheck={false}
                        />
                      </label>
                      <p>{t('format')}</p>
                      <button className="primary-button">{t('check')}</button>
                    </form>
                  )
                )}
                {!review && desk.isSuccess && desk.data.recent.length > 0 && (
                  <details>
                    <summary className="cursor-pointer py-2">{t('recent')}</summary>
                    {desk.data.recent.map((r) => (
                      <button
                        className="block border-b py-3 text-start underline"
                        key={r.operation}
                        onClick={() => lookup(r.operation)}
                      >
                        {options.find((s) => s.context === r.context)?.title ?? t('public')} ·{' '}
                        {r.source} @ {r.revision} · {value(r.purpose)} · {r.operation}
                      </button>
                    ))}
                  </details>
                )}
              </>
            )}
          </fieldset>
        </>
      )}
    </section>
  )
}
