'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { z } from 'zod'
import type { Actor, Case } from '@/contracts/access-review'
import {
  kinds,
  purposes,
  type Kind,
  type Eligible,
  type Inspection,
  type Proof,
} from '@/contracts/private-evidence'
import { useEvidence, type Target } from '@/lib/api/use-evidence'

type Work = ReturnType<typeof useEvidence>
const box = 'space-y-3 rounded-md border p-3 text-sm [overflow-wrap:anywhere]'
const button = 'min-h-11 rounded-md border px-3 disabled:opacity-50'
const input = 'min-h-11 rounded-md border bg-background px-2 w-full min-w-0'

export function EvidenceLookup({ user }: { user: Actor }) {
  const t = useTranslations('userData.evidence')
  const [value, find] = useState('')
  const op = z.uuid().safeParse(value.trim())
  return (
    <details className={box}>
      <summary className="cursor-pointer py-2">{t('lookup')}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          find(String(new FormData(e.currentTarget).get('operation') ?? ''))
        }}
      >
        <label>
          {t('operation')}
          <input
            name="operation"
            autoComplete="off"
            className={input}
            required
            maxLength={36}
            onChange={() => find('')}
          />
        </label>
        <button className={button}>{t('recover')}</button>
      </form>
      {value &&
        (op.success ? (
          <Evidence key={user.actor + value} target={{ ...user, mode: 'lookup', op: op.data }} />
        ) : (
          <p role="alert">{t('rejected')}</p>
        ))}
    </details>
  )
}

export function EvidenceEntry({ target }: { target: Case }) {
  const t = useTranslations('userData.evidence')
  const [opened, set] = useState(false)
  return (
    <section className={box} aria-label={t('title')}>
      <h3 className="font-semibold">{t('title')}</h3>
      {opened ? (
        <Evidence target={{ ...target, mode: 'apply' }} />
      ) : (
        <button className={button} onClick={() => set(true)}>
          {t('start')}
        </button>
      )}
    </section>
  )
}

function Stamp({ value }: { value: string }) {
  const fmt = useFormatter()
  return (
    <time dateTime={value}>
      {fmt.dateTime(new Date(value), { dateStyle: 'short', timeStyle: 'medium' })}
    </time>
  )
}

function Scope({
  fields,
  minutes,
  canExport,
}: {
  fields: Kind[]
  minutes: number
  canExport: boolean
}) {
  const t = useTranslations('userData.evidence')
  return (
    <p>
      {fields.map((k) => t(k)).join(' · ')} · {t('time', { n: minutes })} ·{' '}
      {t(canExport ? 'withExport' : 'viewOnly')}
    </p>
  )
}

function ProofLine({ r, receipt }: { r: Inspection; receipt?: Proof }) {
  const t = useTranslations('userData.evidence')
  const a = r.application,
    d = r.decision,
    h = receipt?.access ?? r.latest
  return (
    <div className="space-y-1">
      <p role="status">
        {t('state')} · {t(r.state)}
      </p>
      <p>
        {t('origin')} {r.origin} · {t('caseRevision', { n: a.revision })}
      </p>
      <p>
        {t('material')} {r.material} · {t('version', { n: a.version })}
      </p>
      <p>
        {t('request')} {r.case}
      </p>
      <p>
        {t('submitted')} {a.operation} · <Stamp value={r.submitted} />
      </p>
      <strong>
        {t('selected')} · {t(a.purpose)}
      </strong>
      <Scope fields={kinds.filter((k) => !!a.fields[k])} minutes={a.minutes} canExport={a.export} />
      {d && (
        <>
          <p>
            {t('decision')} {d.operation} · <Stamp value={d.at} />
          </p>
          <p>{t(d.reason)}</p>
          {d.expires && (
            <>
              <strong>{t('open')}</strong>
              <Scope fields={d.fields} minutes={d.minutes} canExport={d.export} />
              <p>
                {t('until')} <Stamp value={d.expires} />
              </p>
            </>
          )}
        </>
      )}
      {r.ended && (
        <p>
          {t(r.ended.reason)} · <Stamp value={r.ended.at} />
          {r.ended.operation && ' · ' + t('stopped') + ' ' + r.ended.operation}
        </p>
      )}
      <p>{t('count', { n: r.count })}</p>
      {h && (
        <p>
          {t(receipt?.access ? 'access' : 'latest')} · {t(h.action)} {t(h.field)}{' '}
          {h.action === 'view' ? t('part', { n: h.part + 1 }) : ''} · {t('size', { n: h.size })} ·{' '}
          <Stamp value={h.at} /> · {h.operation}
        </p>
      )}
    </div>
  )
}

function Fields({
  possible,
  ceiling,
  canExport,
  review,
  busy,
  onSubmit,
}: {
  possible: Kind[]
  ceiling: number
  canExport: boolean
  review: boolean
  busy: boolean
  onSubmit: (fields: Kind[], minutes: number, allow: boolean) => void
}) {
  const t = useTranslations('userData.evidence')
  const [empty, mark] = useState(false)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const fields = possible.filter((k) => data.has(k))
        mark(!fields.length)
        if (fields.length) onSubmit(fields, Number(data.get('minutes')), data.has('export'))
      }}
    >
      <fieldset className="min-w-0 space-y-2" disabled={busy}>
        <legend>{t(review ? 'narrow' : 'fields')}</legend>
        {possible.map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name={k} />
            {t(k)}
          </label>
        ))}
        {empty && <p role="alert">{t('decline')}</p>}
        <label>
          {t('duration')}
          <input
            required
            className={input}
            type="number"
            name="minutes"
            min="1"
            max={ceiling}
            defaultValue={Math.min(15, ceiling)}
          />
        </label>
        {canExport && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name="export" />
            {t(review ? 'allowExport' : 'exportRight')}
          </label>
        )}
        <button className={button}>{t(review ? 'approve' : 'preview')}</button>
      </fieldset>
    </form>
  )
}

function RequestForm({
  workspace: w,
  target,
  work,
}: {
  workspace: Eligible
  target: Case
  work: Work
}) {
  const t = useTranslations('userData.evidence')
  const [purpose, choose] = useState('')
  const [draft, preview] = useState<{ fields: Kind[]; minutes: number; canExport: boolean }>()
  return (
    <div className="space-y-3">
      <p>
        {t('origin')} {target.id}
      </p>
      <p>
        {t('material')} {w.material} · {t('version', { n: w.version })}
      </p>
      <p>{t('hint')}</p>
      <label>
        {t('purpose')}
        <select
          className={input}
          disabled={!!draft || work.busy}
          value={purpose}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">—</option>
          {purposes.map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </label>
      {draft ? (
        <section className={box}>
          <h4>{t('selected')}</h4>
          <Scope {...draft} />
          {draft.fields.map((k) => (
            <p key={k}>
              {t(k)} · {w.fields[k]}
            </p>
          ))}
          <p>{t('noLink')}</p>
          <button
            className={button}
            disabled={work.busy}
            onClick={() =>
              void work.perform({
                action: 'apply',
                body: {
                  purpose,
                  version: w.version,
                  revision: target.revision,
                  minutes: draft.minutes,
                  export: draft.canExport,
                  fields: Object.fromEntries(draft.fields.map((k) => [k, w.fields[k]])),
                },
              })
            }
          >
            {t('confirm')}
          </button>
          <button className={button} disabled={work.busy} onClick={() => preview(undefined)}>
            {t('change')}
          </button>
        </section>
      ) : (
        <Fields
          possible={kinds.filter((k) => !!w.fields[k])}
          ceiling={60}
          canExport={w.export}
          review={false}
          busy={!purpose || work.busy}
          onSubmit={(fields, minutes, canExport) => preview({ fields, minutes, canExport })}
        />
      )}
    </div>
  )
}

function ReviewForm({ r, target, work }: { r: Inspection; target: Case; work: Work }) {
  const t = useTranslations('userData.evidence')
  const [reason, choose] = useState('')
  const options = kinds.filter((k) => !!r.application.fields[k])
  return (
    <>
      <Fields
        possible={options}
        ceiling={r.application.minutes}
        canExport={r.application.export}
        review
        busy={work.busy}
        onSubmit={(fields, minutes, allow) => {
          const reduced =
            fields.length !== options.length ||
            minutes !== r.application.minutes ||
            r.application.export !== allow
          void work.perform({
            action: 'review',
            body: {
              revision: target.revision,
              outcome: 'approve',
              reason: reduced ? 'narrowed' : 'necessary',
              fields,
              minutes,
              export: allow,
            },
          })
        }}
      />
      <label>
        {t('returnReason')}
        <select className={input} value={reason} onChange={(e) => choose(e.target.value)}>
          <option value="">—</option>
          {(['wrong_scope', 'insufficient'] as const).map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </label>
      <button
        disabled={!reason || work.busy}
        className={button}
        onClick={() =>
          void work.perform({
            action: 'review',
            body: { revision: target.revision, outcome: 'return', reason },
          })
        }
      >
        {t('return')}
      </button>
    </>
  )
}

function Viewer({ r, work, w }: { r: Inspection; work: Work; w: Eligible }) {
  const t = useTranslations('userData.evidence')
  const d = r.decision,
    p = work.preview
  const show = (field: string, part = 0, action: 'view' | 'export' = 'view') =>
    void work.perform({
      action,
      body: { approval: d?.operation, field, part, action, revision: r.application.revision },
    })
  return (
    <div className="space-y-3">
      <p>{t('noLink')}</p>
      <p>{t('hint')}</p>
      {d?.fields.map((k) => (
        <div key={k} className="flex flex-wrap items-center gap-2">
          <span>{t(k)}</span>
          <button className={button} disabled={work.busy} onClick={() => show(k)}>
            {t('view')} · {t(k)}
          </button>
          {d.export && w.export && (
            <button className={button} disabled={work.busy} onClick={() => show(k, 0, 'export')}>
              {t('export')} · {t(k)}
            </button>
          )}
        </div>
      ))}
      {p && (
        <section className={box}>
          <button className={button} onClick={work.clear}>
            {t('close')}
          </button>
          <p>{t('part', { n: p.part + 1 })}</p>
          <pre className="max-h-80 overflow-y-auto [overflow-wrap:anywhere] whitespace-pre-wrap">
            {p.text}
          </pre>
          <button
            className={button}
            disabled={!p.part || work.busy}
            onClick={() => show(p.field, p.part - 1)}
          >
            {t('prev')}
          </button>
          <button
            className={button}
            disabled={!p.more || work.busy}
            onClick={() => show(p.field, p.part + 1)}
          >
            {t('next')}
          </button>
        </section>
      )}
    </div>
  )
}

export function Evidence({ target }: { target: Target }) {
  const work = useEvidence(target)
  const t = useTranslations('userData.evidence')
  const r = work.current ?? work.proof?.request,
    w = work.workspace
  const [next, replace] = useState('')
  const handle = work.current && !work.error && !work.pending && !work.busy
  const pending = r?.state === 'pending',
    active = r?.state === 'approved'
  const canApply =
    w?.eligible && target.mode === 'apply' && !work.error && !work.pending && !active && !pending
  return (
    <section className={box}>
      {target.mode === 'review' && <h3>{t('review')}</h3>}
      {(work.loading || work.busy) && <p role="status">{t('loading')}</p>}
      {work.pending && (
        <p>
          {t('operation')} {work.pending}
        </p>
      )}
      {work.error && <p role="alert">{t(work.error)}</p>}
      {w && !w.eligible && <p>{t('role')}</p>}
      {r && (
        <ProofLine r={r} receipt={work.proof?.request.case === r.case ? work.proof : undefined} />
      )}
      <button className={button} disabled={work.busy || work.loading} onClick={work.refresh}>
        {t('refresh')}
      </button>
      {canApply &&
        w?.eligible &&
        target.mode === 'apply' &&
        (!r || next === r.case ? (
          <RequestForm key={JSON.stringify(w.fields)} target={target} work={work} workspace={w} />
        ) : (
          <button className={button} onClick={() => replace(r.case)}>
            {t('reapply')}
          </button>
        ))}
      {handle && r && target.mode === 'review' && pending && (
        <ReviewForm r={r} target={target} work={work} />
      )}
      {handle && r && (active || (pending && target.mode === 'apply')) && (
        <button
          className={button}
          onClick={() =>
            void work.perform({
              action: 'end',
              body: {
                revision: r.application.revision,
                reason: pending ? 'withdrawn' : target.mode === 'apply' ? 'completed' : 'risk',
              },
            })
          }
        >
          {t(pending ? 'withdraw' : 'stop')}
        </button>
      )}
      {handle && active && r && w?.eligible && <Viewer r={r} w={w} work={work} />}
    </section>
  )
}
