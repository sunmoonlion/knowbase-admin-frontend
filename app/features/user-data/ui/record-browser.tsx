'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { z } from 'zod'
import { ChoicePanel, useCompactPicker } from '@/components/common/specialty-picker'
import { SpecialtyFilters } from '@/components/common/specialty-filters'
import type { Actor } from '@/contracts/access-review'
import {
  classificationCriteria,
  classificationIssue,
  selectedPaths,
  type SearchGroup,
} from '@/contracts/specialty'
import { origins, qualities, type Catalog, type Entry } from '@/contracts/governed-editions'
import { denied } from '@/lib/api/use-recorded'
import { useRecords, type Terms } from '../api/governed-editions'
import { PublicReading } from './public-reading'
import { AdminReadError } from '@/lib/api/read-json'
import { RecordDetail, RecordLookup } from './record-detail'

const button = 'min-h-11 rounded-md border px-3 text-sm font-medium disabled:opacity-50'
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border px-2 bg-background'
const grid = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3'

function Filters({ catalog, submit }: { catalog: Catalog; submit: (terms: Terms) => void }) {
  const t = useTranslations('userData.records')
  const label = useTranslations('specialty')
  const mobile = useCompactPicker()
  const [draft, edit] = useState<SearchGroup[] | null>()
  const [category, choose] = useState('')
  const [groups, set] = useState<SearchGroup[] | null>(null)
  const [invalid, warn] = useState(false)
  function reset() {
    choose('')
    set(null)
    edit(undefined)
    warn(false)
  }
  const any = <option value="">{t('any')}</option>
  return (
    <form
      className="space-y-3 text-sm"
      onReset={() => {
        reset()
        submit({})
      }}
      onSubmit={(event) => {
        event.preventDefault()
        if (draft !== undefined) return
        const fields = Object.fromEntries(
          Array.from(new FormData(event.currentTarget), ([k, v]) => [k, String(v).trim()]).filter(
            ([k, v]) => k && v,
          ),
        )
        if (
          (fields.material && !z.uuid().safeParse(fields.material).success) ||
          (fields.start && fields.end && fields.start > fields.end) ||
          groups?.some((g) => classificationIssue(g, catalog.catalog, false))
        ) {
          warn(true)
          return
        }
        warn(false)
        submit({ ...fields, classification: classificationCriteria(groups) })
      }}
    >
      <p className="text-muted-foreground">{t('scope')}</p>
      <div className={grid}>
        <label>
          {t('q')}
          <input className={field} type="search" maxLength={120} name="q" />
        </label>
        <label>
          {t('category')}
          <select
            className={field}
            value={category}
            onChange={(e) => choose(e.target.value)}
            name="category"
          >
            {any}
            {Object.entries(catalog.categories).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('docType')}
          <select key={category} className={field} name="doc_type">
            {any}
            {Object.entries(catalog.types)
              .filter(([, v]) => !category || v[1] === category)
              .map(([key, v]) => (
                <option key={key} value={key}>
                  {v[0]}
                </option>
              ))}
          </select>
        </label>
      </div>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer py-2 font-medium">{t('advanced')}</summary>
        <div className={grid + ' mb-4'}>
          {(['material', 'subject', 'start', 'end'] as const).map((k) => (
            <label key={k} className="min-w-0">
              {t(k)}
              <input
                className={field}
                type={k === 'start' || k === 'end' ? 'date' : 'text'}
                name={k}
              />
            </label>
          ))}
          {(['origin', 'quality'] as const).map((k) => (
            <label key={k}>
              {t(k)}
              <select className={field} name={k}>
                {any}
                {(k === 'origin' ? origins : qualities).map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {mobile ? (
          <div className="space-y-2">
            {groups?.map((group, index) => (
              <p key={index}>
                {group.unclassified
                  ? label('unclassified')
                  : selectedPaths(group, catalog.catalog).join(' · ')}{' '}
                {group.descendants && label('descendants')}
              </p>
            ))}
            <button type="button" className={button} onClick={() => edit(groups)}>
              {label('choose')}
            </button>
          </div>
        ) : (
          <SpecialtyFilters vocabulary={catalog.catalog} groups={groups} set={set} />
        )}
        {draft !== undefined && (
          <ChoicePanel
            mobile={mobile}
            title={label('choose')}
            count={
              draft?.reduce(
                (n, g) =>
                  n + g.specialties.length + g.service_industries.length + Number(g.unclassified),
                0,
              ) ?? 0
            }
            cancel={() => edit(undefined)}
            apply={() => {
              set(draft)
              edit(undefined)
            }}
            invalid={draft?.some((g) => !!classificationIssue(g, catalog.catalog, false))}
          >
            <SpecialtyFilters vocabulary={catalog.catalog} groups={draft} set={edit} />
          </ChoicePanel>
        )}
      </details>
      {invalid && <p role="alert">{t('invalid')}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={button + ' bg-primary text-primary-foreground'}>{t('search')}</button>
        <button className={button} type="reset">
          {t('reset')}
        </button>
      </div>
    </form>
  )
}

export function RecordBrowser(user: Actor) {
  const t = useTranslations('userData.records')
  const p = useTranslations('userData.pages')
  const params = useSearchParams()
  const [key, show] = useState(() => params.get('edition'))
  const [terms, filter] = useState<Terms>({})
  const [pages, turn] = useState<string[]>([])
  const list = useRef<HTMLElement>(null)
  const position = useRef(0)
  const { catalog, entry, save, rows } = useRecords(user, { ...terms, after: pages.at(-1) }, key)
  function open(id: string | null) {
    if (!key) position.current = window.scrollY
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('edition', id)
    else url.searchParams.delete('edition')
    window.history.replaceState(null, '', url)
    show(id)
    requestAnimationFrame(() => {
      if (id) list.current?.scrollIntoView()
      else window.scrollTo(0, position.current)
    })
  }
  const error = catalog.error || (key ? entry.error : rows.error)
  if (denied(error) || save.failure === 'denied') return <p role="alert">{t('denied')}</p>
  const data = catalog.data,
    page = rows.data
  function card(r: Entry) {
    return (
      <article key={r.edition} className="flex min-w-0 flex-col gap-2 rounded-lg border p-4">
        <div className="text-muted-foreground flex flex-wrap justify-between gap-2 text-sm">
          <span>{t(r.origin)}</span>
          <span>{t(r.quality)}</span>
        </div>
        <h3 className="font-medium">{r.public ? r.name || t('noName') : t('private')}</h3>
        <p className="text-sm">
          {[
            r.subject,
            r.end,
            r.doc_type && data?.types[r.doc_type]?.[0],
            t('edition', { number: r.version }),
            r.current && t('active'),
            r.disabled && t('disabled'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-muted-foreground text-xs break-all">{r.material}</p>
        <button className={button + ' mt-auto self-start'} onClick={() => open(r.edition)}>
          {t('open')}
        </button>
      </article>
    )
  }
  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]" ref={list}>
      <RecordLookup save={save} open={open} initial={params.get('operation')} />
      {key && (
        <button className={button} onClick={() => open(null)}>
          ← {t('back')}
        </button>
      )}
      {data && (
        <div hidden={!!key}>
          <Filters
            catalog={data}
            submit={(input) => {
              turn([])
              filter(input)
              void catalog.refetch()
            }}
          />
        </div>
      )}
      {error ? (
        <div role="alert">
          {t('unavailable')}{' '}
          <button
            className={button}
            onClick={() => {
              void catalog.refetch()
              void (key ? entry : rows).refetch()
            }}
          >
            {t('refresh')}
          </button>
        </div>
      ) : !data ? (
        <p role="status">{t('loading')}</p>
      ) : key ? (
        entry.data ? (
          <RecordDetail
            key={key + ':' + entry.data.description_revision}
            item={entry.data}
            catalog={data}
            user={user}
            save={save}
            open={open}
          />
        ) : (
          <p role="status">{t('loading')}</p>
        )
      ) : !page || rows.isFetching ? (
        <p role="status">{t('loading')}</p>
      ) : (
        <>
          <h2 className="font-semibold">
            {page.total ? t('total', { count: page.total }) : t('none')}
          </h2>
          <div className={grid}>{page.records.map(card)}</div>
          <div className="flex gap-2">
            <button
              className={button}
              disabled={!pages.length}
              onClick={() => turn(pages.slice(0, -1))}
            >
              {p('previous')}
            </button>
            <button
              className={button}
              disabled={!page.after}
              onClick={() => {
                if (page.after) turn([...pages, page.after])
              }}
            >
              {p('next')}
            </button>
          </div>
        </>
      )}
      {key &&
        entry.data &&
        entry.data.read_access !== 'none' &&
        (!error || (error instanceof AdminReadError && (!error.status || error.status >= 500))) && (
          <PublicReading
            key={key}
            user={user}
            item={entry.data}
            offline={!!error}
            refresh={entry.refetch}
          />
        )}
    </section>
  )
}
