'use client'

import { useState } from 'react'
import { useNow, useTranslations } from 'next-intl'
import { bases } from '@/contracts/access-review'
import { reference, type Command, type Note, type Review } from '@/contracts/disposal'
import { Moment } from '@/components/common/disposal-steps'

export function RetentionNote({ note }: { note: Note }) {
  const t = useTranslations('userData.disposal')
  const basis = useTranslations('userData.accessReviews')
  return (
    <div className="bg-muted grid gap-1 rounded-md p-2">
      <p>
        {t('decision.' + note.action)} · {basis(note.reason)} · <Moment value={note.at} />
      </p>
      <p>
        {t('hold.ref')} <span>{note.reference}</span>
      </p>
      {note.next_review && (
        <p>
          {t('hold.next')} <Moment value={note.next_review} />
        </p>
      )}
    </div>
  )
}

export function RetentionReview({
  view,
  busy,
  submit,
}: {
  view: Review
  busy: boolean
  submit: (cmd: Command) => Promise<void>
}) {
  const t = useTranslations('userData.disposal')
  const basis = useTranslations('userData.accessReviews')
  const evidence = useTranslations('disposalEvidence')
  const [action, choose] = useState<Note['action'] | ''>('')
  const [reason, set] = useState('')
  const [ref, enter] = useState('')
  const [next, schedule] = useState('')
  const [agreed, agree] = useState(false)
  const now = useNow({ updateInterval: 30000 })
  const info = view.retention
  if (!info || !view.record || !view.record_revision) return <p role="alert">{t('changed')}</p>
  const due = Date.parse(next + '+08:00')
  const later = due > Math.max(now.getTime(), Date.parse(info.next_review))
  const ready =
    !!action &&
    !!reason &&
    reference.safeParse(ref.trim()).success &&
    (action !== 'retain' || later) &&
    (action !== 'proceed' || (info.can_proceed && agreed))
  const field = 'min-h-11 w-full min-w-0 rounded-md border bg-background px-2'
  return (
    <section className="grid min-w-0 gap-3">
      <h4 className="font-semibold">{t('hold.title')}</h4>
      <p>
        {t('record')} {view.record} · {t('revision', { revision: view.record_revision })} ·{' '}
        {t('decision.' + info.origin)}
      </p>
      {info.due && (
        <p>
          {t('hold.due')} <Moment value={info.due} />
        </p>
      )}
      <p>
        {t('hold.next')} <Moment value={info.next_review} />
      </p>
      <ul>
        {info.plans.map((p) => (
          <li className="py-1" key={p.version}>
            <strong>
              {t('edition', { number: p.version })} · {evidence('scope.' + p.effect)}
            </strong>
            {p.reasons.length > 0 && (
              <p>{p.reasons.map((k) => evidence('effect.' + k)).join(' / ')}</p>
            )}
          </li>
        ))}
      </ul>
      {info.notes.map((n) => (
        <div key={n.operation}>
          <p>
            {t('operation')} {n.operation}
          </p>
          <RetentionNote note={n} />
        </div>
      ))}
      {!info.can_proceed && <p role="status">{t('hold.blocked')}</p>}
      <form
        className="grid min-w-0 gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!ready || busy || !action) return
          const data = {
            revision: view.revision,
            preview: view.preview,
            reason,
            reference: ref.trim(),
          }
          void submit(
            action === 'retain'
              ? { ...data, action, next_review: new Date(due).toISOString() }
              : { ...data, action },
          )
        }}
      >
        <label>
          {t('hold.choose')}
          <select
            className={field}
            value={action}
            onChange={(e) => {
              choose(e.target.value as typeof action)
              agree(false)
            }}
          >
            <option value="">{t('choose')}</option>
            <option value="supplement">{t('decision.supplement')}</option>
            <option value="retain">{t('decision.retain')}</option>
            {info.can_proceed && <option value="proceed">{t('decision.proceed')}</option>}
          </select>
        </label>
        {action && (
          <>
            <label>
              {t('reason')}
              <select className={field} value={reason} onChange={(e) => set(e.target.value)}>
                <option value="">{t('choose')}</option>
                {bases.map((k) => (
                  <option key={k} value={k}>
                    {basis(k)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('hold.ref')}
              <input
                className={field}
                value={ref}
                autoComplete="off"
                maxLength={96}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
            <p className="text-muted-foreground text-xs">{t('authorityHint')}</p>
            {action === 'retain' && (
              <>
                <label>
                  {t('hold.until')}
                  <input
                    className={field}
                    type="datetime-local"
                    value={next}
                    onChange={(e) => schedule(e.target.value)}
                  />
                </label>
                {next && !later && <p role="alert">{t('hold.later')}</p>}
              </>
            )}
            {action === 'proceed' && (
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={agreed} onChange={(e) => agree(e.target.checked)} />
                {t('hold.verify')}
              </label>
            )}
            <button
              disabled={busy || !ready}
              className="min-h-11 rounded-md border px-3 disabled:opacity-50"
            >
              {action === 'retain'
                ? t('confirm', { action: t('decision.retain') })
                : t('decision.' + action)}
            </button>
          </>
        )}
      </form>
    </section>
  )
}
