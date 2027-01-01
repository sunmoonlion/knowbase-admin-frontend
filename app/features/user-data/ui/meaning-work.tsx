'use client'

import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useRef, useState, type JSX } from 'react'
import { z } from 'zod'
import {
  actions,
  desk,
  kinds,
  preview,
  receipt,
  type Action,
  type Change,
  type Command,
  type Desk,
  type Impact,
  type Receipt,
  type Source,
} from '@/contracts/meaning-work'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'
import { denied, useRecorded, type GovernanceSession } from '@/lib/api/use-recorded'
import { MeaningEdit } from './meaning-edit'
import { Difference, Evidence, FieldUses, List, RecordView, type Lookup } from './meaning-record'

const path = '/api/admin/v1/user-data/meaning-work'
const fields = [
  'kind',
  'status',
  'industry',
  'name',
  'context',
  'offset',
  'uses',
  'dispute',
] as const
function home(mapping: boolean): string {
  return mapping ? '?view=mappings' : '?view=definitions'
}
function picker({ batch, code }: Source): string {
  return '&batch=' + batch + '&code=' + encodeURIComponent(code)
}
type Workspace = { data: Desk; mapping: boolean; lookup: Lookup }
type Check = (change: Change) => void

function Search({ data, mapping, lookup }: Workspace): JSX.Element {
  const t = useTranslations('work')
  const purposeText = useTranslations('meanings.value')
  const params = useSearchParams()
  const offset = Number(params.get('offset') ?? 0)
  const page = (move: number): string => {
    const next = new URLSearchParams(params)
    next.set('offset', String(offset + move))
    return '?' + next.toString()
  }
  const [q, filter] = useState('')
  const [source, choose] = useState('')
  const choices = data.sources.filter(
    (s) =>
      data.grants[s.context]?.draft &&
      (s.code + ' ' + s.concept.label).toLowerCase().includes(q.toLowerCase().trim()),
  )
  const selected = choices.find((s) => picker(s) === source)
  const scope = (key: string): string => {
    const item = data.origins.find((s) => s.context === key)
    return item
      ? [
          item.title ?? t(item.scope),
          item.source + ' @ ' + item.revision,
          purposeText(item.purpose),
        ].join(' · ')
      : ''
  }
  return (
    <div className="space-y-5">
      <section className="space-y-2 rounded border p-3">
        <h3>{t('fromSource')}</h3>
        {data.sources.some((s) => data.grants[s.context]?.draft) ? (
          <>
            <label className="schema-field">
              {t('findSource')}
              <input
                value={q}
                onChange={(e) => {
                  filter(e.target.value)
                  choose('')
                }}
              />
            </label>
            <label className="schema-field min-w-0">
              {t('source')}
              <select
                className="max-w-full"
                value={source}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">{t('choose')}</option>
                {choices.map((s) => (
                  <option key={picker(s)} value={picker(s)}>
                    {s.concept.label} · {s.code} · {scope(s.context)}
                  </option>
                ))}
              </select>
            </label>
            {!choices.length && <p>{t('empty')}</p>}
            {selected && (
              <a className="primary-button" href={home(mapping) + picker(selected)}>
                {t('startDraft')}
              </a>
            )}
          </>
        ) : (
          <p>{t('noSource')}</p>
        )}
        <a className="secondary-button" href="?view=imports">
          {t('batches')}
        </a>
      </section>
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <input name="view" type="hidden" value={mapping ? 'mappings' : 'definitions'} />
        <label className="schema-field">
          {t('filterName')}
          <input maxLength={160} name="name" defaultValue={params.get('name') ?? ''} />
        </label>
        <label className="schema-field">
          {t('scope')}
          <select name="context" defaultValue={params.get('context') ?? ''}>
            <option value="">{t('all')}</option>
            {data.origins.map((o) => (
              <option key={o.context} value={o.context}>
                {scope(o.context)}
              </option>
            ))}
          </select>
        </label>
        {!mapping && (
          <label className="schema-field">
            {t('kind')}
            <select name="kind" defaultValue={params.get('kind') ?? ''}>
              <option value="">{t('all')}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="schema-field">
          {t('industryFilter')}
          <select name="industry" defaultValue={params.get('industry') ?? ''}>
            <option value="">{t('all')}</option>
            {data.industries.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field">
          {t('status')}
          <select name="status" defaultValue={params.get('status') ?? ''}>
            <option value="">{t('all')}</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {t('state.' + a)}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field">
          {t('uses')}
          <input name="uses" defaultValue={params.get('uses') ?? ''} />
        </label>
        <label className="schema-field">
          {t('dispute')}
          <select name="dispute" defaultValue={params.get('dispute') ?? ''}>
            <option value="">{t('all')}</option>
            <option value="conflict">{t('conflict')}</option>
            <option value="clear">{t('clear')}</option>
          </select>
        </label>
        <div className="reference-actions">
          <button className="primary-button">{t('search')}</button>
          <a href={home(mapping)} className="secondary-button">
            {t('reset')}
          </a>
        </div>
      </form>
      {data.records.length ? <List items={data.records} lookup={lookup} /> : <p>{t('empty')}</p>}
      <div className="reference-actions">
        {offset > 0 && <a href={page(-Math.min(offset, 30))}>{t('previous')}</a>}
        {data.more && <a href={page(30)}>{t('next')}</a>}
      </div>
    </div>
  )
}

function Decisions({ data, mapping, lookup, check }: Workspace & { check: Check }): JSX.Element {
  const t = useTranslations('work')
  const purposeText = useTranslations('meanings.value')
  const head = data.current
  const source = data.sources[0]
  const [editing, edit] = useState(!head)
  const origin = data.origins.find((o) => o.context === source?.context)
  if (!source || !origin) return <p role="alert">{t('unavailable')}</p>
  const rights = data.grants[source.context]
  function controls(base: string, available: Action[]): JSX.Element | null {
    const ops = available.filter((a) => a !== 'save')
    if (!ops.length) return null
    return (
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          const click = (event.nativeEvent as SubmitEvent).submitter
          const action = ops.find((a) => a === click?.getAttribute('value'))
          if (action)
            check({
              action,
              base,
              batch: source.batch,
              code: source.code,
              reason: String(new FormData(event.currentTarget).get('reason')).trim(),
            })
        }}
      >
        <label className="schema-field">
          {t('reason')}
          <textarea name="reason" required maxLength={600} rows={2} />
        </label>
        <div className="reference-actions">
          {ops.map((a) => (
            <button className="secondary-button" key={a} type="submit" value={a}>
              {t('previewAction', { action: t('action.' + a) })}
            </button>
          ))}
        </div>
      </form>
    )
  }
  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded border p-3">
        <h3>
          {t('source')} · {source.code} · {source.concept.label}
        </h3>
        <p>
          {origin.title ?? t(origin.scope)} · {origin.source} @ {origin.revision} ·{' '}
          {purposeText(origin.purpose)}
        </p>
        <a className="underline" href={'?view=imports&operation=' + source.batch}>
          {t('batches')} · {source.batch}
        </a>
        <details>
          <summary className="cursor-pointer py-2">{t('sourceEvidence')}</summary>
          <p>{source.concept.aliases.join(' · ')}</p>
          {Object.entries(source.concept.attributes).map(
            ([k, v]) =>
              v && (
                <p key={k}>
                  {k} · {Array.isArray(v) ? v.join(' · ') : v}
                </p>
              ),
          )}
          <p>SHA-256 · {source.digest}</p>
        </details>
      </section>
      {head && (
        <>
          <h3 className="font-semibold">
            {t('current')} · {head.name} · {t('revision')} {head.revision} ·{' '}
            {t('state.' + head.action)}
          </h3>
          <p>
            {t('actor')} · {head.actor} · {head.created_at}
          </p>
          {head.reason && (
            <p>
              {t('reason')} · {head.reason}
            </p>
          )}
          <details>
            <summary className="cursor-pointer py-2">{t('history')}</summary>
            <List items={data.history} lookup={lookup} />
          </details>
          {data.states.map((s) => (
            <section key={s.version} className="space-y-2 rounded border p-3">
              <p>
                {t('revision')} {s.revision} · {t('sequence')} {s.sequence} ·{' '}
                {t('live.' + s.status)}
              </p>
              <button className="py-1 text-start underline" onClick={() => lookup(s.operation)}>
                {t('read')} · {s.operation}
              </button>
              <a className="block py-2 underline" href={home(false) + '&uses=' + s.version}>
                {t('byRef')}
              </a>
              <FieldUses use={s.usage} />
              {rights.publish &&
                s.operation !== head.operation &&
                s.status !== 'block' &&
                controls(s.operation, s.status === 'retire' ? ['block'] : ['retire', 'block'])}
            </section>
          ))}
          <Difference after={head.document} data={data} />
          {!editing && controls(head.operation, data.actions)}
          {data.actions.includes('save') && (
            <button className="secondary-button" onClick={() => edit(!editing)}>
              {t(editing ? 'keep' : 'edit')}
            </button>
          )}
        </>
      )}
      {editing && (head ? data.actions.includes('save') : rights.draft) && (
        <MeaningEdit data={data} mapping={mapping} source={source} check={check} />
      )}
      {!head && !rights.draft && <p>{t('denied')}</p>}
    </div>
  )
}
type Review = {
  change: Change
  impact: Impact
  body: Receipt['document']
  before?: Receipt['document']
}
type Problem = 'invalid' | 'changed' | 'unavailable' | 'denied' | 'identity'

export function WorkPanel({
  mapping,
  ...session
}: GovernanceSession & { mapping: boolean }): JSX.Element {
  const t = useTranslations('work')
  const params = useSearchParams()
  const action = useRecorded<Receipt, Command>(session, path, receipt)
  const { receipt: item, pending } = action
  const [review, setReview] = useState<Review>()
  const [error, report] = useState<Problem>()
  const [busy, wait] = useState(false)
  const gate = useRef(false)
  const top = useRef<HTMLHeadingElement>(null)
  const op = item?.operation ?? params.get('operation')
  const batch = params.get('batch'),
    code = params.get('code')
  const target = new URLSearchParams()
  if (op) target.set('operation', op)
  else if (batch && code) {
    target.set('batch', batch)
    target.set('code', code)
  } else {
    for (const key of fields) {
      const v = params.get(key)
      if (v) target.set(key, v)
    }
    if (mapping) target.set('kind', 'mapping')
  }
  const url = path + (target.size ? '?' + target.toString() : '')
  const query = useQuery({
    queryKey: ['meaning-work', session.actor, url, item?.operation ?? null],
    queryFn: () =>
      readJson(
        desk.refine((data) =>
          op
            ? !!data.current &&
              data.history.some((r) => r.operation === op) &&
              (!item || data.current.term === item.term)
            : batch && code
              ? data.sources.length === 1 &&
                data.sources[0].batch === batch &&
                data.sources[0].code === code
              : !data.current,
        ),
        url,
      ),
    gcTime: 0,
    retry: false,
    enabled: !pending && !action.busy,
  })
  const data = query.data
  const focused = !!(op || (batch && code))
  const locked = busy || action.busy
  const revoked = denied(query.error) || error === 'denied' || action.failure === 'denied'
  const failure = error ?? action.failure
  function focus(): void {
    top.current?.focus()
    top.current?.scrollIntoView?.({ block: 'start' })
  }
  function reset(): void {
    report(undefined)
    setReview(undefined)
  }
  async function lookup(id: string): Promise<void> {
    if (gate.current) return
    reset()
    await action.lookup(id)
    focus()
  }
  async function check(change: Change): Promise<void> {
    if (gate.current || locked || pending || revoked || !query.isSuccess) return
    gate.current = true
    wait(true)
    reset()
    try {
      const impact = preview.parse(
        await requestJson(path + '/preview', {
          method: 'POST',
          body: change,
          csrfToken: session.csrfToken,
        }),
      )
      const correct = data?.states.find((state) => state.operation === change.base)
      const body =
        change.action === 'save'
          ? change.document
          : change.action === 'block' || change.action === 'retire'
            ? correct?.document
            : change.base === data?.current?.operation
              ? data.current.document
              : undefined
      if (!body) {
        report('changed')
        return
      }
      const old = data?.states.find((state) => state.version === impact.current)
      const before =
        change.action === 'save' ? data?.current?.document : correct ? undefined : old?.document
      setReview({ change, impact, body, before })
    } catch (e) {
      report(
        denied(e)
          ? 'denied'
          : e instanceof ApiClientError
            ? e.problem.code === 'meaning_identity'
              ? 'identity'
              : e.status === 409
                ? 'changed'
                : [400, 404, 422].includes(e.status)
                  ? 'invalid'
                  : 'unavailable'
            : 'unavailable',
      )
    } finally {
      gate.current = false
      wait(false)
      focus()
    }
  }
  async function send(): Promise<void> {
    if (!review || locked || revoked || !query.isSuccess) return
    const { change, impact } = review
    reset()
    await action.send(
      { change, preview: impact.digest },
      (r) =>
        r.action === change.action &&
        r.impact.digest === impact.digest &&
        r.batch === change.batch &&
        r.code === change.code,
    )
    focus()
  }

  const back = new URLSearchParams()
  back.set('view', mapping ? 'mappings' : 'definitions')
  for (const key of fields) {
    const v = params.get(key)
    if (v) back.set(key, v)
  }
  return (
    <section className="reference-card min-w-0 space-y-4 text-sm wrap-anywhere">
      <h2 tabIndex={-1} ref={top} className="scroll-mt-24">
        {t(mapping ? 'mappingTitle' : 'title')}
      </h2>
      {revoked ? (
        <div role="alert">
          <p>{t('denied')}</p>
          <a className="secondary-button" href={home(mapping)}>
            {t('refresh')}
          </a>
        </div>
      ) : (
        <>
          <p>{t('notice')}</p>
          {failure && !review && (
            <p role="alert">{t(failure === 'identity' ? 'different' : failure)}</p>
          )}
          {locked && <p role="status">{t('busy')}</p>}
          <fieldset disabled={locked} className="min-w-0 space-y-4">
            {pending ? (
              <div className="reference-actions">
                <p>
                  {t('pending')} · {pending}
                </p>
                <button className="primary-button" onClick={() => lookup(pending)}>
                  {t('read')}
                </button>
              </div>
            ) : (
              <>
                <form
                  className="reference-actions items-end"
                  key={op}
                  onSubmit={(e) => {
                    e.preventDefault()
                    const id = String(new FormData(e.currentTarget).get('op')).trim()
                    if (!z.uuid().safeParse(id).success) {
                      report('invalid')
                      return
                    }
                    void lookup(id)
                  }}
                >
                  <label className="schema-field min-w-0 grow">
                    {t('operation')}
                    <input name="op" required defaultValue={op ?? ''} />
                  </label>
                  <button className="secondary-button">{t('read')}</button>
                  {focused && (
                    <a className="secondary-button" href={'?' + back.toString()}>
                      {t('back')}
                    </a>
                  )}
                </form>
                {item && !review && <RecordView item={item} lookup={lookup} />}
                {query.isError && (
                  <div role="alert">
                    <p>{t('stale')}</p>
                    <button className="secondary-button" onClick={() => query.refetch()}>
                      {t('refresh')}
                    </button>
                  </div>
                )}
                {query.isPending && <p role="status">{t('loading')}</p>}
                {query.isSuccess && data && (
                  <>
                    {review && (
                      <section className="space-y-4">
                        <h3 className="font-semibold">
                          {t('previewAction', { action: t('action.' + review.change.action) })} ·{' '}
                          {review.change.code}
                        </h3>
                        {review.change.action !== 'save' && (
                          <p>
                            {t('reason')} · {review.change.reason}
                          </p>
                        )}
                        <Difference after={review.body} before={review.before} data={data} />
                        <Evidence value={review.impact} />
                        {['retire', 'block'].includes(review.change.action) && (
                          <p>
                            {t(review.change.action === 'block' ? 'stopNotice' : 'retireNotice')}
                          </p>
                        )}
                        <div className="reference-actions">
                          {!(
                            review.impact.issues.length &&
                            ['publish', 'approve'].includes(review.change.action)
                          ) && (
                            <button className="primary-button" onClick={send}>
                              {t('confirm', { action: t('action.' + review.change.action) })}
                            </button>
                          )}
                          <button className="secondary-button" onClick={reset}>
                            {t('revise')}
                          </button>
                        </div>
                      </section>
                    )}
                    <div hidden={!!review}>
                      {focused ? (
                        <Decisions
                          key={data.current?.operation ?? url}
                          data={data}
                          mapping={mapping}
                          lookup={lookup}
                          check={check}
                        />
                      ) : (
                        <Search data={data} mapping={mapping} lookup={lookup} />
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </fieldset>
        </>
      )}
    </section>
  )
}
