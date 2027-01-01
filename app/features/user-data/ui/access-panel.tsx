'use client'

import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import {
  type Actor,
  type Case,
  type Scope,
  type Filter,
  type RecordRow,
  cases,
  location,
  keys,
  history,
} from '@/contracts/access-review'
import { requestJson } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'
import { formatBytes } from '@/lib/format-bytes'
import { share } from '../model/user-data'
import { AccessDecision, ReportLookup } from '@/components/admin/access-decision'

const base = '/api/admin/v1/user-data/access-reviews'
const button = 'min-h-11 px-3 rounded-md border disabled:opacity-50'
const input = 'min-h-11 px-2 bg-background rounded-md border w-full min-w-0'
const queryOptions = {
  initialPageParam: null as string | null,
  retry: false,
  gcTime: 0,
  getNextPageParam: (last: { after: string | null }) => last.after,
}
function ScopeSummary({ item }: { item: Scope }) {
  const t = useTranslations('userData.accessReviews')
  return (
    <div className="space-y-1 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">{t('reference', { id: item.case, revision: item.revision })}</p>
      <p>
        {t('origin', { id: item.origin })} · {t(item.reason)}
      </p>
      <p>
        {t(item.beneficiary)} · {t('material')} {item.material} ·{' '}
        {t('edition', { n: item.version })}
      </p>
      <p>
        {item.bytes_used !== null && item.quota_bytes
          ? t('amount', {
              bytes: formatBytes(item.bytes_used),
              quota: formatBytes(item.quota_bytes),
              ratio: share(item.bytes_used, item.quota_bytes),
            })
          : t('excluded')}
      </p>
    </div>
  )
}

export function AccessPanel({
  actor,
  csrf,
  locale,
  query = {},
}: Actor & { locale: string; query?: Record<string, string | string[] | undefined> }) {
  const t = useTranslations('userData.accessReviews')
  const list = '/' + locale + '/user-data/access-reviews'
  if (!Object.keys(query).length) return <Worklist actor={actor} list={list} />
  const pin = location.safeParse(query)
  if (!pin.success) return <p role="alert">{t('invalid')}</p>
  const scope = { actor, csrf, id: pin.data.case, revision: Number(pin.data.revision) }
  return (
    <section className="space-y-4 [overflow-wrap:anywhere]">
      <a className="inline-block py-3 underline" href={list}>
        {t('back')}
      </a>
      <AccessDecision key={actor + scope.id + scope.revision} target={scope} mode="resolve">
        {(action) => <AccessTrail target={scope} action={action} />}
      </AccessDecision>
    </section>
  )
}
function Worklist({ actor, list }: { actor: string; list: string }) {
  const t = useTranslations('userData.accessReviews')
  const work = useInfiniteQuery({
    ...queryOptions,
    queryKey: ['access-reviews', actor],
    queryFn: async ({ pageParam }) => {
      const data = await readJson(cases, base + (pageParam ? '?after=' + pageParam : ''))
      if (data.after && (data.after !== data.items.at(-1)?.case || data.after === pageParam))
        throw new Error()
      return data
    },
  })
  return (
    <section className="reference-card space-y-4">
      <ReportLookup actor={actor} />
      <button
        type="button"
        className={button}
        onClick={() => void work.refetch()}
        disabled={work.isFetching}
      >
        {t('refresh')}
      </button>
      {work.isPending && <p role="status">{t('loading')}</p>}
      {work.isError && <p role="alert">{t('failed')}</p>}
      {work.isSuccess && (
        <>
          {!work.data.pages[0].items.length && <p>{t('empty')}</p>}
          {work.data.pages
            .flatMap((p) => p.items)
            .map((item) => (
              <article key={item.case} className="space-y-2 border-t pt-3">
                <ScopeSummary item={item} />
                <a
                  className="inline-flex min-h-11 items-center underline"
                  href={list + '?case=' + item.case + '&revision=' + item.revision}
                >
                  {t('open')}
                </a>
              </article>
            ))}
          {work.hasNextPage && (
            <button
              type="button"
              className={button}
              disabled={work.isFetching}
              onClick={() => void work.fetchNextPage()}
            >
              {t('more')}
            </button>
          )}
        </>
      )}
    </section>
  )
}

function AccessTrail({ target, action }: { target: Case; action: React.ReactNode }) {
  const t = useTranslations('userData.accessReviews')
  const format = useFormatter()
  const [filter, change] = useState<Filter>()
  const { actor, id, revision, csrf } = target
  const detail = useInfiniteQuery({
    ...queryOptions,
    queryKey: ['access-history', actor, id, revision, filter],
    queryFn: async ({ pageParam }) => {
      const data = history.parse(
        await requestJson<unknown>(base + '/' + id + '/lookup', {
          method: 'POST',
          csrfToken: csrf,
          body: { revision, ...filter, after: pageParam },
        }),
      )
      if (
        data.scope.case !== id ||
        data.scope.revision !== revision ||
        data.items.some((row) =>
          row.version === null ? !row.missing : row.version !== data.scope.version,
        ) ||
        (data.after && (data.after !== data.items.at(-1)?.id || data.after === pageParam))
      )
        throw new Error()
      return data
    },
  })
  const page = detail.data?.pages[0]
  if (detail.isPending) return <p role="status">{t('loading')}</p>
  if (
    detail.isError ||
    !page ||
    detail.data.pages.some(
      (p) => p.scope.material !== page.scope.material || p.scope.version !== page.scope.version,
    )
  )
    return (
      <div role="alert">
        <p>{t('failed')}</p>
        <button
          type="button"
          className={button}
          disabled={detail.isFetching}
          onClick={() => void detail.refetch()}
        >
          {t('refresh')}
        </button>
      </div>
    )
  return (
    <section className="space-y-4">
      <ScopeSummary item={page.scope} />
      <p className="text-muted-foreground text-sm">
        {t('checked', {
          at: format.dateTime(new Date(page.checked_at), {
            dateStyle: 'medium',
            timeStyle: 'medium',
          }),
        })}
      </p>
      <form
        key={JSON.stringify(filter)}
        className="grid gap-2 sm:grid-cols-[auto_1fr_auto_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          const by = keys.find((v) => v === fields.get('by')),
            match = String(fields.get('match') ?? '').trim()
          if (by && match) change({ by, match })
        }}
      >
        <label>
          {t('by')}
          <select name="by" className={input} defaultValue={filter?.by}>
            {keys.map((key) => (
              <option value={key} key={key}>
                {t(key)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          {t('key')}
          <input
            name="match"
            className={input}
            defaultValue={filter?.match}
            required
            maxLength={160}
            autoComplete="off"
          />
        </label>
        <button type="submit" className={button}>
          {t('find')}
        </button>
        <button type="reset" className={button} onClick={() => change(undefined)}>
          {t('reset')}
        </button>
      </form>
      <p className="text-muted-foreground text-sm">{t('hint')}</p>
      {!page.items.length && <p role="status">{t('none')}</p>}
      <ol className="divide-y">
        {detail.data.pages
          .flatMap((p) => p.items)
          .map((row) => (
            <RecordItem key={row.id} row={row} />
          ))}
      </ol>
      {detail.hasNextPage && (
        <button
          type="button"
          className={button}
          disabled={detail.isFetching}
          onClick={() => void detail.fetchNextPage()}
        >
          {t('more')}
        </button>
      )}
      {!detail.isFetching && action}
    </section>
  )
}

function RecordItem({ row: r }: { row: RecordRow }) {
  const t = useTranslations('userData.accessReviews'),
    format = useFormatter()
  const time = (v: string) =>
    format.dateTime(new Date(v), { dateStyle: 'medium', timeStyle: 'medium' })
  const term = (key: string | null) =>
    key && t.has('terms.' + key) ? t('terms.' + key) : t('unverified')
  return (
    <li className="space-y-1 py-3 text-sm [overflow-wrap:anywhere]">
      <strong>
        {t(r.kind)} · {time(r.at)}
      </strong>
      <p>
        {r.version ? t('edition', { n: r.version }) : t('unknownVersion')} · {term(r.purpose)} ·{' '}
        {r.app || 'KnowBase'}
      </p>
      <p>
        {t('source')} {term(r.basis)} · {t('range')} {term(r.allowed)} · {t('transfer')}{' '}
        {t(r.transfer)}
      </p>
      <p>
        {t('validity')} {t(r.current)} {r.until && t('until', { at: time(r.until) })}
      </p>
      {r.rule && r.operation && (
        <p>
          {t('rule')} {r.rule} · {t('operation')} {r.operation}
        </p>
      )}
      {r.renditions.map((pin) => (
        <p key={pin.kind + '-' + pin.revision}>
          {term(pin.kind)} · {t('rev', { n: pin.revision })}
        </p>
      ))}
      {r.missing && <p>{t('missing')}</p>}
      <details>
        <summary className="min-h-10 cursor-pointer py-2">{t('details')}</summary>
        <p>
          {t('receipt')} {r.id}
        </p>
        {r.authorization && (
          <p>
            {t('authorization')} {r.authorization} {r.revision && t('rev', { n: r.revision })}
          </p>
        )}
        {r.task && (
          <p>
            {t('task')} {r.task}
          </p>
        )}
        {r.call && (
          <p>
            {t('call')} {r.call}
          </p>
        )}
      </details>
    </li>
  )
}
