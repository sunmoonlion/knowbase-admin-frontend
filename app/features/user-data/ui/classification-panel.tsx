'use client'

import { useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import type { Change, Overview } from '@/contracts/classification'
import { useCommands, useOverview } from '../api/classification'
import { catalog, create, type Directory } from '../model/classification'
import { DimensionList, DimensionDetail, DimensionForm } from './document-dimensions'
import { Browse, Detail, Impact } from './classification-directory'
import { EditorForm } from './classification-edit'

export type EditorSession = {
  actor: string
  csrfToken: string
  revision?: string
  initialCode?: string
}

export function ClassificationPanel(session: EditorSession) {
  const t = useTranslations('classification')
  const query = useOverview(session.actor, session.revision)
  return (
    <section className="reference-card text-sm wrap-anywhere" aria-label={t('title')}>
      <h2>{t('title')}</h2>
      <form method="get" className="reference-actions items-end">
        <label className="schema-field">
          {t('lookupVersion')}
          <input type="number" name="revision" defaultValue={session.revision} required min="1" />
        </label>
        <button className="secondary-button" type="submit">
          {t('history')}
        </button>
        {session.revision && (
          <a href={session.initialCode ? '?node=' + encodeURIComponent(session.initialCode) : '?'}>
            {t('latest')}
          </a>
        )}
      </form>
      {query.isPending ? (
        <p>{t('loading')}</p>
      ) : !query.data ? (
        <p role="alert">{t('readFailed')}</p>
      ) : (
        <DirectoryView
          key={JSON.stringify([session.actor, session.revision, session.initialCode])}
          stale={query.isError}
          {...session}
          data={query.data}
        />
      )}
    </section>
  )
}

function GroupExample({
  dir,
  example,
  change,
}: {
  dir: Directory
  example: Overview['example']
  change?: Change['node']
}) {
  const t = useTranslations('classification')
  if (!example) return null
  const [a, b] = example.groups
  const label = (code: string) => {
    const node =
      change?.code === code && change.kind !== 'dimension' ? change : dir.byCode.get(code)
    return node ? dir.path(node) : code
  }
  const fields = [a, b, { industry: b.industry, specialty: a.specialty }]
  return (
    <section aria-label={t('example')} className="space-y-2 rounded border p-3">
      <h4>{t('example')}</h4>
      <p>{t('sampleExplanation')}</p>
      <ol className="space-y-1">
        {fields.map(({ industry, specialty }, i) => (
          <li key={industry + '-' + specialty}>
            {t(i === 2 ? 'crossed' : 'together')} · {label(industry)}
            {specialty ? ' + ' + label(specialty) : ''}
            <strong> · {t(example.results[i] ? 'yesHit' : 'noHit')}</strong>
          </li>
        ))}
      </ol>
    </section>
  )
}
function DirectoryView({
  actor,
  csrfToken,
  revision,
  data,
  stale,
  initialCode,
}: { data: Overview; stale: boolean } & EditorSession) {
  const t = useTranslations('classification')
  const dir = useMemo(() => catalog(data), [data])
  const [edit, set] = useState<Change & { base: number }>()
  const { pending, result, review, problem, send, preview, lookup, reset, busy } = useCommands(
    actor,
    csrfToken,
    () => set(undefined),
  )
  const start = (value?: Change) => {
    reset()
    set(value ? { ...value, base: data.revision } : undefined)
  }
  const canEdit = !revision && data.rights.some((r) => r.edit)
  const canPublish =
    review &&
    (review.node.kind !== 'specialty' ? dir.global : dir.right(review.node.industry))?.publish
  const field = (code: string) => data.dimensions.find((f) => f.code === code)
  const name = (node: Change['node']) =>
    node.kind === 'dimension' ? (field(node.code)?.label ?? node.code) : dir.path(node)
  const previous = review && dir.byCode.get(review.node.code)
  const prior = review?.node.kind === 'dimension' ? field(review.node.code) : undefined
  const receipt = result && (
    <p role="status" className="reference-notice">
      {'change' in result
        ? t('published', { n: result.revision })
        : t('saved', { name: name(result.node), n: result.version })}{' '}
      · {result.operation}
    </p>
  )
  if (stale)
    return (
      <>
        {receipt}
        <p role="alert">{t('readFailed')}</p>
      </>
    )
  return (
    <>
      {receipt}
      <p>
        {t('summary', {
          revision: data.revision,
          industries: data.definition.industries.length,
          specialties: data.definition.specialties.length,
        })}
      </p>
      {data.unconfirmed !== null && <p>{t('unconfirmed', { count: data.unconfirmed })}</p>}
      {!revision && (
        <fieldset disabled={busy} className="space-y-2">
          {problem && problem !== 'unknown' && (
            <p role="alert" className="crud-error">
              {t(problem)}
            </p>
          )}
          {pending ? (
            <div>
              <p role="alert">
                {t(busy ? 'checking' : 'unknown')} · {pending}
              </p>
              <button type="button" className="secondary-button" onClick={() => lookup(pending)}>
                {t('recover')}
              </button>
            </div>
          ) : (
            !edit &&
            !review && (
              <details>
                <summary>{t('lookup')}</summary>
                <form
                  className="reference-actions items-end"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void lookup(String(new FormData(e.currentTarget).get('operation')).trim())
                  }}
                >
                  <label className="schema-field">
                    {t('operation')}
                    <input name="operation" required />
                  </label>
                  <button type="submit" className="secondary-button">
                    {t('lookup')}
                  </button>
                </form>
              </details>
            )
          )}
        </fieldset>
      )}
      <fieldset className="min-w-0 space-y-4" disabled={busy || Boolean(pending)}>
        {edit ? (
          edit.node.kind === 'dimension' ? (
            <DimensionForm
              fields={data.dimensions}
              initial={edit.node}
              cancel={() => start()}
              save={(node) =>
                send('draft', {
                  node,
                  version: edit.version,
                  draft: edit.draft,
                  base: edit.base,
                })
              }
            />
          ) : (
            <EditorForm
              edit={{ ...edit, node: edit.node }}
              dir={dir}
              cancel={() => start()}
              save={(body) => send('draft', { ...body, base: edit.base })}
            />
          )
        ) : review ? (
          <div className="space-y-3">
            <h3>{t('changes', { n: review.base })}</h3>
            {previous && (
              <>
                <p>{t('was')}</p>
                <Detail node={previous} dir={dir} />
              </>
            )}
            {prior && (
              <>
                <p>{t('wasRule')}</p>
                <DimensionDetail fields={data.dimensions} value={prior} />
              </>
            )}
            <p>{t('will')}</p>
            {review.node.kind === 'dimension' ? (
              <DimensionDetail fields={data.dimensions} value={review.node} />
            ) : (
              <Detail node={review.node} dir={dir} />
            )}
            {review.place_before && (
              <p>
                {t('before')} · {dir.byCode.get(review.place_before)?.label}
              </p>
            )}
            <Impact impact={review.impact} dimension={!!prior} />
            <GroupExample dir={dir} example={review.example} change={review.node} />
            <p>{t('otherImpact')}</p>
            <div className="reference-actions">
              {canPublish && (
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => send('publish', { change: review.change, preview: review.digest })}
                >
                  {t('publish')}
                </button>
              )}
              <button className="secondary-button" type="button" onClick={() => start()}>
                {t('back')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {canEdit && (
              <button type="button" className="primary-button" onClick={() => start(create())}>
                {t(dir.global?.edit ? 'newIndustry' : 'suggest')}
              </button>
            )}
            {!revision &&
              data.drafts.map((d) => (
                <div key={d.draft} className="reference-actions">
                  <span>
                    {t(d.suggestion ? 'suggestion' : 'draft')} · {name(d.node)} · {d.version}
                  </span>
                  {canEdit && d.mine && (
                    <button className="secondary-button" type="button" onClick={() => start(d)}>
                      {t('continue')}
                    </button>
                  )}
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => preview(d.operation)}
                  >
                    {t('preview')}
                  </button>
                </div>
              ))}
          </>
        )}
        <div hidden={!!edit || !!review}>
          <Browse
            dir={dir}
            edit={canEdit ? start : undefined}
            actor={actor}
            revision={data.revision}
            initialCode={initialCode}
          />
        </div>
        {!edit && !review && (
          <>
            <GroupExample dir={dir} example={data.example} />
            <DimensionList
              fields={data.dimensions}
              start={!revision && dir.global?.edit ? start : undefined}
            />
          </>
        )}
      </fieldset>
      <h3>{t('sync')}</h3>
      {!data.sync.length && <p>{t('unverified')}</p>}
      <div className="grid gap-2 lg:grid-cols-2">
        {data.sync.map((row) => (
          <details key={row.app} className="rounded border p-3">
            <summary>
              {row.app} · {row.applied ? t('adopted', { n: row.applied }) : t('unverified')}
            </summary>
            <p>
              {t('indexed')} · {row.indexed ?? t('unverified')}
            </p>
            <p>
              {t('checked')} · {row.checked_at ?? t('unverified')}
            </p>
            {row.issue && (
              <p>
                {t('issue')} · {row.issue}
              </p>
            )}
          </details>
        ))}
      </div>
    </>
  )
}
