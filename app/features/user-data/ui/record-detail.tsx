'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { InterventionEntry } from '@/components/admin/access-decision'
import { EvidenceEntry } from '@/components/admin/private-evidence'
import { SpecialtyPicker } from '@/components/common/specialty-picker'
import { selection, classificationIssue } from '@/contracts/specialty'
import type { Catalog, Detail, Receipt, Entry } from '@/contracts/governed-editions'
import type { Actor } from '@/contracts/access-review'
import { useComparison, type Edit, type Save } from '../api/governed-editions'
import { denied } from '@/lib/api/use-recorded'
import { formatBytes } from '@/lib/format-bytes'

const button = 'min-h-11 rounded-md border px-3 text-sm font-medium disabled:opacity-50'
const panel = 'min-w-0 space-y-2 rounded-lg border p-4 text-sm'
const field = 'w-full min-h-11 rounded-md border px-2 bg-background'

function Decision({ value }: { value: Receipt }) {
  const t = useTranslations('userData.records')
  const fmt = useFormatter()
  return (
    <article className="space-y-1 border-t pt-2">
      <h4 className="font-medium">
        {t('proof', { revision: value.revision })} ·{' '}
        {fmt.dateTime(new Date(value.at), { dateStyle: 'short', timeStyle: 'short' })}
      </h4>
      <p>
        {value.before.join(' · ') || t('general')} → {value.after.join(' · ') || t('general')}
      </p>
      <p>{value.reason}</p>
      <p className="text-xs break-all">{value.operation}</p>
    </article>
  )
}
type Open = (id: string) => void
export function RecordLookup({
  save,
  initial,
  open,
}: {
  save: Save
  initial: string | null
  open: Open
}) {
  const t = useTranslations('userData.records')
  const [op, set] = useState(initial ?? '')
  return (
    <div className="space-y-2 text-sm">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save.lookup(save.pending || op.trim())
        }}
      >
        <label className="max-w-full flex-auto">
          {t('operation')}
          <input
            className={field}
            value={save.pending || op}
            readOnly={!!save.pending}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button className={button} disabled={save.busy || !(save.pending || op.trim())}>
          {t('lookup')}
        </button>
      </form>
      {save.pending && (
        <p className="break-all">
          {t('operation')} · {save.pending}
        </p>
      )}
      {save.failure && <p role="alert">{t(save.failure)}</p>}
      {save.receipt && (
        <div role="status" className={panel}>
          <Decision value={save.receipt} />
          <button
            className={button}
            onClick={() => {
              if (save.receipt) open(save.receipt.edition)
            }}
          >
            {t('open')}
          </button>
        </div>
      )}
    </div>
  )
}

type Props = { user: Actor; item: Detail; catalog: Catalog; save: Save }
function Editor({ item, catalog, user, save }: Props) {
  const t = useTranslations('userData.records')
  const [editing, toggle] = useState(false)
  const [value, set] = useState(() =>
    selection({
      affiliations: item.groups,
      classification_revision: catalog.catalog.classification_revision,
    }),
  )
  const [proposed, compare] = useState<Edit | null>(null)
  const [reason, explain] = useState('')
  const key = item.record.edition
  const preview = useComparison(user, key, proposed)
  const view = preview.data
  const blocked = !!save.pending || save.busy
  const issue = classificationIssue(value, catalog.catalog, true)
  if (denied(preview.error)) return <p role="alert">{t('denied')}</p>
  if (!editing)
    return (
      <button className={button} disabled={blocked} onClick={() => toggle(true)}>
        {t('edit')}
      </button>
    )
  return (
    <div className="space-y-3 border-t pt-3">
      <SpecialtyPicker
        vocabulary={catalog.catalog}
        value={value}
        set={(change) => {
          compare(null)
          set({ ...value, ...change })
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          className={button}
          disabled={!!issue || blocked || preview.isFetching}
          onClick={() => {
            if (item.description_revision !== null)
              compare({
                revision: item.description_revision,
                selection: {
                  revision: catalog.catalog.classification_revision,
                  service_industries: value.service_industries,
                  specialties: value.specialties,
                },
              })
          }}
        >
          {t('preview')}
        </button>
        <button
          className={button}
          disabled={save.busy}
          onClick={() => {
            toggle(false)
            compare(null)
            set(
              selection({
                affiliations: item.groups,
                classification_revision: catalog.catalog.classification_revision,
              }),
            )
            explain('')
          }}
        >
          {t('cancel')}
        </button>
      </div>
      {preview.isError && <p role="alert">{t('noChange')}</p>}
      {view && proposed && !preview.isError && (
        <>
          <p>
            {t('before')} · {view.before.join(' · ') || t('general')}
          </p>
          <p>
            {t('after')} · {view.after.join(' · ') || t('general')}
          </p>
          <label>
            {t('reason')}
            <input
              className={field}
              value={reason}
              maxLength={120}
              onChange={(e) => explain(e.target.value)}
            />
          </label>
          <button
            className={button + ' bg-primary text-primary-foreground'}
            disabled={blocked || reason.trim().length < 2 || preview.isFetching}
            onClick={() =>
              void save.send(
                { ...proposed, signature: view.signature, reason: reason.trim() },
                (r) =>
                  r.edition === key &&
                  r.signature === view.signature &&
                  r.revision === proposed.revision + 1,
              )
            }
          >
            {t('save')}
          </button>
        </>
      )}
    </div>
  )
}

function Summary({ r, catalog }: { r: Entry; catalog: Catalog }) {
  const t = useTranslations('userData.records')
  return (
    <>
      <h3 className="text-base font-semibold">
        {r.public ? r.name || t('noName') : t('private')} · {t('edition', { number: r.version })}
      </h3>
      <p>
        {[
          t(r.origin),
          r.doc_type && catalog.types[r.doc_type]?.[0],
          r.subject,
          r.current && t('active'),
          t(r.quality),
          r.disabled && t('disabled'),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {r.end && (
        <p>
          {r.start || t('unknownField')} — {r.end}
        </p>
      )}
      {r.disclosed && (
        <p>
          {t('disclosed')} · {r.disclosed}
        </p>
      )}
    </>
  )
}

function Source({ item, id = item.record.edition }: { item: Detail; id?: string }) {
  const t = useTranslations('userData.records')
  const fmt = useFormatter()
  const source = item.sources.find((s) => s.edition === id)
  if (!source) return <p>{t('restricted')}</p>
  return (
    <dl className="space-y-2">
      <div>
        <dt className="text-muted-foreground">{t('location')}</dt>
        <dd>{source.location || t('unknownField')}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{t('received')}</dt>
        <dd>
          {fmt.dateTime(new Date(source.received), { dateStyle: 'short', timeStyle: 'short' })}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{t('format')}</dt>
        <dd>
          {source.media} · {formatBytes(source.size)}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{t('digest')}</dt>
        <dd className="font-mono text-xs break-all">{source.digest}</dd>
      </div>

      <div>
        <dt className="text-muted-foreground">{t('impact')}</dt>
        <dd>
          {t('usage', {
            reads: source.reads,
            grants: source.grants,
            references: source.references,
          })}
        </dd>
      </div>
    </dl>
  )
}

export function RecordDetail(props: Props & { open: Open }) {
  const { item, catalog, user, open } = props
  const r = item.record
  const t = useTranslations('userData.records')
  return (
    <div className="space-y-4">
      <section className={panel}>
        <h2 className="font-semibold">{t('overview')}</h2>
        <Summary r={r} catalog={catalog} />
        <p>
          {t('material')} · {r.material}
        </p>
        {r.public && r.current && (
          <>
            <p>
              {t('paths')} · {item.paths.join(' · ') || t('general')}
            </p>
            {!!item.saved_paths.length && (
              <p>
                {t('saved')} · {item.saved_paths.join(' · ')}
              </p>
            )}
          </>
        )}
        {item.editable && <Editor {...props} />}
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        <section className={panel}>
          <h2 className="font-semibold">{t('source')}</h2>
          <Source item={item} />
        </section>
        <section className={panel}>
          <h2 className="font-semibold">{t('readings')}</h2>
          {!item.readings.length && <p>{t('missing')}</p>}
          {item.readings.map((row) => (
            <div key={row.kind} className="space-y-1 border-t pt-2">
              <h3 className="font-medium">
                {t(row.kind)} · {t(row.quality)}
              </h3>
              <p>
                {t('readingVersion', { number: row.number })} · {t('rule')} {row.rule}
              </p>
              {row.facts !== null && row.raw !== null && (
                <p>{t('facts', { raw: row.raw, facts: row.facts })}</p>
              )}
            </div>
          ))}
        </section>
      </div>
      {r.case && r.revision && (
        <InterventionEntry
          key={'limit-' + r.case + ':' + r.revision}
          target={{ ...user, id: r.case, revision: r.revision }}
        />
      )}
      {!r.public && r.case && r.revision && (
        <EvidenceEntry
          key={r.case + ':' + r.revision}
          target={{ ...user, id: r.case, revision: r.revision }}
        />
      )}
      {item.versions.length > 1 && (
        <section className={panel}>
          <h2 className="font-semibold">{t('versionList')}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {item.versions.map((v) => (
              <article className={panel} key={v.edition}>
                <Summary r={v} catalog={catalog} />
                <Source item={item} id={v.edition} />
                <button
                  className={button}
                  disabled={r.edition === v.edition}
                  onClick={() => open(v.edition)}
                >
                  {t('open')}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      {r.public && (
        <section className={panel}>
          <h2 className="font-semibold">{t('history')}</h2>
          {!item.history.length ? (
            <p>{t('empty')}</p>
          ) : (
            item.history.map((value) => <Decision key={value.operation} value={value} />)
          )}
        </section>
      )}
    </div>
  )
}
