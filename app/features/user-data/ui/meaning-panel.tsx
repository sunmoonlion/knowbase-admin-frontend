'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { FormEvent } from 'react'
import { choices, type Definition } from '@/contracts/meanings'
import { AdminReadError } from '@/lib/api/read-json'
import { useDefinitions } from '../api/meanings'

const base = '?view=meanings'
const attributes = ['group', 'document_class', 'publisher', 'cas_element']
const link = (query: URLSearchParams) => base + (query.size ? '&' + query.toString() : '')
const target = (row: Definition) => [row.source, row.revision, row.concept.code].join('/')

function reveal(button: HTMLButtonElement | null) {
  if (!button) return
  button.focus({ preventScroll: true })
  button.scrollIntoView({ block: 'start' })
}

function Filters({ params, editions }: { params: URLSearchParams; editions: string[] }) {
  const t = useTranslations('meanings')
  const router = useRouter()
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new URLSearchParams()
    for (const [key, value] of new FormData(event.currentTarget)) {
      const parts = attributes.includes(key) ? String(value).split('|') : [String(value)]
      for (const part of parts) if (part.trim()) values.append(key, part.trim())
    }
    router.push(link(values) + '#results')
  }
  function field(name: string) {
    return (
      <label key={name} className="schema-field min-w-0">
        {t(name)}
        <input
          name={name}
          defaultValue={params.getAll(name).join('|')}
          maxLength={name === 'artifact_digest' ? 64 : 256}
          spellCheck={false}
        />
      </label>
    )
  }
  return (
    <form onSubmit={search} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {['label', 'code', 'revision'].map(field)}
        <label className="schema-field">
          {t('edition')}
          <select name="edition" defaultValue={params.get('edition') ?? ''}>
            <option value="">{t('current')}</option>
            {[...new Set([...editions, ...params.getAll('edition')])].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <details
        className="space-y-3"
        open={[...params.keys()].some(
          (k) => !['label', 'code', 'revision', 'edition', 'after'].includes(k),
        )}
      >
        <summary className="cursor-pointer py-2 font-medium">{t('filters')}</summary>
        <p className="text-muted-foreground">{t('match')}</p>
        <div className="grid gap-3 lg:grid-cols-2">
          {Object.entries(choices).map(([field, items]) => (
            <fieldset className="min-w-0" key={field}>
              <legend className="font-medium">{t(field)}</legend>
              <div className="flex flex-wrap gap-x-4">
                {items.map((value) => (
                  <label key={value} className="flex cursor-pointer items-center gap-2 py-2">
                    <input
                      type="checkbox"
                      name={field}
                      value={value}
                      defaultChecked={params.getAll(field).includes(value)}
                    />
                    {t('value.' + value.replaceAll('.', '_'))}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <p>{t('multiple')}</p>
        <div className="grid gap-3 sm:grid-cols-2">{attributes.map(field)}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          {['location', 'artifact_digest'].map(field)}
        </div>
      </details>
      <div className="reference-actions">
        <button className="primary-button">{t('search')}</button>
        <a className="secondary-button" href={base}>
          {t('clear')}
        </a>
      </div>
    </form>
  )
}

function Evidence({ row }: { row: Definition }) {
  const t = useTranslations('meanings')
  const source = row.concept
  return (
    <div className="space-y-4 pt-2">
      <dl className="grid gap-2 sm:grid-cols-2">
        {source.aliases.length > 0 && (
          <div>
            <dt>{t('aliases')}</dt>
            <dd>{source.aliases.join(' · ')}</dd>
          </div>
        )}
        {Object.entries(source.attributes).map(
          ([key, value]) =>
            value && (
              <div key={key}>
                <dt className="text-muted-foreground">{t(key)}</dt>
                <dd>
                  {[value]
                    .flat()
                    .map((v) =>
                      (key === 'company_types' || key === 'statement') && t.has('value.' + v)
                        ? t('value.' + v)
                        : v,
                    )
                    .join(' · ')}
                </dd>
              </div>
            ),
        )}
      </dl>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          {choices.stage.map((stage) => {
            const uses = row.uses.filter((item) => item.stage === stage)
            return (
              uses.length > 0 && (
                <div key={stage}>
                  <h4 className="font-medium">{t('value.' + stage)}</h4>
                  {uses.map((use) => (
                    <p key={use.application + use.purpose}>
                      {t('value.' + use.application)} · {t('value.' + use.purpose)}
                    </p>
                  ))}
                </div>
              )
            )
          })}
          {row.uses.length === 0 && <p>{t('noUse')}</p>}
        </div>
        <div className="min-w-0 space-y-2">
          <h4 className="font-medium">{t('refs')}</h4>
          {row.references.length === 0 && <p>{t('noRef')}</p>}
          {row.references.map((r) => (
            <div key={r.application + r.location}>
              <p>
                {t('value.' + r.application)} · {t('value.' + r.purpose)}
              </p>
              <p>{r.location}</p>
              <p className="text-muted-foreground text-xs">SHA-256 · {r.artifact_digest}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function MeaningPanel({ actor }: { actor: string }): React.JSX.Element {
  const w = useTranslations('work')
  const t = useTranslations('meanings')
  const pages = useTranslations('userData.pages')
  const params = new URLSearchParams(useSearchParams().toString())
  const selected = params.get('selected')
  params.delete('selected')
  params.delete('view')
  const query = useDefinitions(actor, params.toString())
  const { data, error } = query
  const status = error instanceof AdminReadError ? error.status : undefined
  const jump = (after: string) => {
    const next = new URLSearchParams(params)
    next.set('after', after)
    return link(next) + '#results'
  }
  function inspect(id: string) {
    const next = new URLSearchParams(params)
    if (id !== selected) next.set('selected', id)
    window.history.replaceState(null, '', link(next))
  }
  return (
    <section className="reference-card text-sm wrap-anywhere" aria-label={t('title')}>
      <h2>{t('title')}</h2>
      <p className="text-muted-foreground">{t('notice')}</p>
      <div className="reference-actions">
        <a href="?view=definitions" className="secondary-button">
          {w('title')}
        </a>
        <a href="?view=mappings" className="secondary-button">
          {w('mappingTitle')}
        </a>
        <a href="?view=imports" className="secondary-button">
          {t('batches')}
        </a>
      </div>
      <Filters
        key={params.toString()}
        params={params}
        editions={error ? [] : (data?.editions ?? [])}
      />
      <div id="results" className="scroll-mt-20 space-y-3" aria-live="polite">
        {query.isFetching ? (
          <p>{t('loading')}</p>
        ) : error ? (
          <div role="alert" className="reference-actions">
            <p>
              {t(
                status === 403
                  ? 'denied'
                  : status === 422 || status === 409 || status === 404
                    ? 'invalid'
                    : 'failed',
              )}
            </p>
            <button className="secondary-button" onClick={() => query.refetch()}>
              {t('retry')}
            </button>
          </div>
        ) : (
          data && (
            <>
              <details>
                <summary className="cursor-pointer py-2">
                  {t('manifest')} · {data.release_id} / {data.edition}
                </summary>
                <p>
                  {data.release_id} · SHA-256 · {data.release_digest}
                </p>
                <p>
                  {data.edition} · SHA-256 · {data.index_digest}
                </p>
              </details>
              {data.items.length === 0 && <p>{t('empty')}</p>}
              {data.items.map((row) => {
                const id = target(row)
                const open = selected === id
                return (
                  <article className="rounded-lg border px-3 pb-2" key={id}>
                    <h3>
                      <button
                        className="w-full scroll-mt-24 space-y-1 pt-3 pb-1 text-start"
                        ref={open ? reveal : undefined}
                        aria-expanded={open}
                        onClick={() => inspect(id)}
                      >
                        <span className="block font-medium">
                          {row.concept.label} · {row.concept.code}
                        </span>
                        <span className="text-muted-foreground block">
                          {t('value.' + row.concept.kind)} · {row.source} @ {row.revision}
                        </span>
                        <span className="block underline">{t(open ? 'collapse' : 'inspect')}</span>
                      </button>
                    </h3>
                    {open && <Evidence row={row} />}
                  </article>
                )
              })}
              <div className="reference-actions">
                {data.previous_cursor && (
                  <a href={jump(data.previous_cursor)} className="secondary-button">
                    {pages('previous')}
                  </a>
                )}
                {data.next_cursor && (
                  <a href={jump(data.next_cursor)} className="secondary-button">
                    {pages('next')}
                  </a>
                )}
              </div>
            </>
          )
        )}
      </div>
    </section>
  )
}
