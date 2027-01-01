'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { z } from 'zod'
import { bases, type Actor } from '@/contracts/access-review'
import {
  type Review,
  type Receipt,
  type Command,
  receipt,
  progress,
  review,
  topics,
  purposes,
} from '@/contracts/disposal'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { useRecorded, denied } from '@/lib/api/use-recorded'
import { RetentionNote, RetentionReview } from './retention-review'
import { SpecialDecision, Terms } from './special-decision'
import { DisposalSteps } from '@/components/common/disposal-steps'
import { formatBytes } from '@/lib/format-bytes'

const base = '/api/admin/v1/user-data/disposals'
const panel = 'min-w-0 space-y-3 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]'
const field = 'min-h-11 w-full min-w-0 rounded-md border bg-background px-2'
const button = 'min-h-11 rounded-md border px-3 disabled:opacity-50'
const inaccessible = (e: unknown) => denied(e) || (e instanceof AdminReadError && e.status === 404)

function Trace({ id, account, proof }: { id: string; account: string; proof?: Receipt }) {
  const t = useTranslations('userData.disposal')
  const format = useFormatter()
  const query = useQuery({
    queryKey: ['disposal-trace', account, id, proof?.operation],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    queryFn: async () => {
      const data = await readJson(progress, base + '/progress/' + z.uuid().parse(id))
      if (
        data.record !== id ||
        data.revision !== data.updates[0].revision ||
        data.state !== data.updates[0].state ||
        (proof &&
          (data.revision < proof.revision ||
            !data.updates.some(
              (e) =>
                e.revision === proof.revision &&
                e.action === proof.action &&
                e.state === proof.state,
            )))
      )
        throw new Error('wrong record')
      return data
    },
  })
  if (inaccessible(query.error)) return <p role="alert">{t('denied')}</p>
  return (
    <article className={panel}>
      <h3 className="font-semibold">
        {t('record')} {id}
      </h3>
      {proof && (
        <div role="status">
          <p>
            {t('operation')} {proof.operation}
          </p>
          <p>
            {t('decision.' + proof.action)} {proof.value ? t('value.' + proof.value) : ''} ·{' '}
            {t('versions')} {proof.versions.join(', ')}
          </p>
          {proof.note && (
            <>
              <RetentionNote note={proof.note} />
              {proof.state === 'held' && <p>{t('hold.follow')}</p>}
            </>
          )}
          {proof.mandate && (
            <Terms
              term={proof.mandate}
              title={t(proof.action === 'request_special' ? 'application' : 'approval')}
            />
          )}
          {proof.next_case && (
            <p>
              {t('follow')} {proof.next_case}
            </p>
          )}
        </div>
      )}
      {query.isError ? (
        <p role="alert">{t('latest')}</p>
      ) : (
        query.data && (
          <>
            <ol>
              {query.data.updates.map((event) => (
                <li key={event.revision}>
                  {t('revision', { revision: event.revision })} · {t('state.' + event.state)} ·{' '}
                  {event.action === 'expired' ? t('approvalEnded') : t('decision.' + event.action)}{' '}
                  ·{' '}
                  {format.dateTime(new Date(event.at), {
                    dateStyle: 'medium',
                    timeStyle: 'medium',
                  })}
                </li>
              ))}
            </ol>
            <DisposalSteps steps={query.data.steps} />
          </>
        )
      )}
      <button className={button} disabled={query.isFetching} onClick={() => void query.refetch()}>
        {t('refresh')}
      </button>
    </article>
  )
}

type Props = { user: Actor; duty: string; target?: { id: string; revision: number } }
export function DisposalPanel({ user, duty, target }: Props) {
  const t = useTranslations('userData.disposal')
  const account = user.actor + '/' + duty
  const path = base + '/' + (target?.id ?? '')
  const save = useRecorded<Receipt, Command>(
    { actor: account, csrfToken: user.csrf },
    path,
    receipt,
    base + '/receipts',
    'disposalOperation',
  )
  const [record, set] = useState<string>()
  const [invalid, bad] = useState(false)
  const locked = !!save.pending || save.busy
  const query = useQuery({
    queryKey: ['disposal', account, target?.id, target?.revision],
    enabled: !!target && !save.receipt && !locked && save.failure !== 'denied',
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    queryFn: async () => {
      const r = await readJson(review, path + '?revision=' + target!.revision)
      if (r.case !== target!.id || r.revision !== target!.revision) throw new Error('case changed')
      return r
    },
  })
  const prompt = !target || !!save.pending
  const link = z.uuid().safeParse(useSearchParams()?.get('disposalOperation'))
  const original = save.pending ?? (!target && link.success ? link.data : '')
  const proof = record ? undefined : save.receipt
  if (save.failure === 'denied') return <p role="alert">{t('denied')}</p>
  return (
    <section className={panel} aria-label={t('title')}>
      {prompt && (
        <details open={!!original && !save.receipt}>
          <summary className="cursor-pointer py-2">{t('lookup')}</summary>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              const id = z.uuid().safeParse(String(data.get('number')).trim())
              bad(!id.success)
              if (!id.success) return
              if (data.get('by') === 'record') set(id.data)
              else {
                set(undefined)
                void save.lookup(id.data)
              }
            }}
          >
            <label>
              {t('by')}
              <select name="by" className={field} disabled={locked}>
                <option value="operation">{t('operation')}</option>
                <option value="record">{t('record')}</option>
              </select>
            </label>
            <label>
              {t('number')}
              <input
                className={field}
                name="number"
                key={original}
                defaultValue={original}
                readOnly={!!save.pending}
                autoComplete="off"
                required
              />
            </label>
            <button className={button} disabled={save.busy}>
              {t('find')}
            </button>
          </form>
        </details>
      )}
      {(invalid || save.failure) && !record && (
        <p role="alert">{t(invalid ? 'invalid' : save.failure!)}</p>
      )}
      {save.pending && (
        <p className="font-mono">
          {t('operation')} {save.pending}
        </p>
      )}
      {save.busy && <p role="status">{t('checking')}</p>}
      {record || proof ? (
        <Trace id={record ?? proof!.record} account={account} proof={proof} />
      ) : (
        target &&
        !locked &&
        (query.isError ? (
          <p role="alert">{t(inaccessible(query.error) ? 'denied' : 'unavailable')}</p>
        ) : query.data ? (
          <Impact
            key={query.data.preview}
            view={query.data}
            busy={query.isFetching}
            submit={async (cmd) => {
              await save.send(
                cmd,
                (r) =>
                  r.case === target.id &&
                  r.action === cmd.action &&
                  (!cmd.value || cmd.value === r.value) &&
                  (!('reference' in cmd) ||
                    (r.record === query.data?.record &&
                      r.note?.reference === cmd.reference &&
                      r.note.reason === cmd.reason &&
                      r.note.action === cmd.action &&
                      r.note.operation === r.operation &&
                      (cmd.action === 'retain'
                        ? !!r.note.next_review &&
                          Date.parse(r.note.next_review) === Date.parse(cmd.next_review)
                        : !r.note.next_review))) &&
                  (!('effect' in cmd) ||
                    (!!r.mandate &&
                      r.mandate.effect === cmd.effect &&
                      Date.parse(r.mandate.until) === Date.parse(cmd.until))) &&
                  (!('approval' in cmd) || r.mandate?.operation === cmd.approval),
              )
            }}
          />
        ) : (
          <p role="status">{t('checking')}</p>
        ))
      )}
      {target && !locked && !proof && !inaccessible(query.error) && (
        <button className={button} disabled={query.isFetching} onClick={() => void query.refetch()}>
          {t('refresh')}
        </button>
      )}
    </section>
  )
}

function Impact({
  view,
  busy,
  submit,
}: {
  view: Review
  busy: boolean
  submit: (body: Command) => Promise<void>
}) {
  const t = useTranslations('userData.disposal')
  const basis = useTranslations('userData.accessReviews')
  const evidence = useTranslations('disposalEvidence')
  const exceptional =
    view.source === 'special_review' ||
    view.source === 'erasure' ||
    !!view.special?.remaining.length
  const release = view.source === 'restore_review'
  const active = view.limits.find((l) => l.record === view.record)
  type Regular = 'reading' | 'purpose' | 'disable' | 'decline' | 'release'
  const [action, choose] = useState<Regular | ''>(release ? 'release' : '')
  const [value, select] = useState('')
  const [reason, set] = useState('')
  const choices = action === 'reading' ? topics : action === 'purpose' ? purposes : []
  const reasons = release
    ? ['resolved', 'mistake']
    : action === 'decline'
      ? ['unfounded', 'insufficient']
      : bases
  const versions =
    active?.versions ??
    (action === 'disable' ? view.versions.map((v) => v.version) : [view.version])
  const blocked = view.limits.some(
    (l) =>
      l.versions.includes(view.version) &&
      (l.facet === 'disable' || (l.facet === action && l.value === value)),
  )
  return (
    <>
      <h3 className="font-semibold">{t('title')}</h3>
      <p>
        {basis('reason')} · {basis(view.reason)}
      </p>
      <p>
        {t('material')} {view.material} · {t('edition', { number: view.version })}
      </p>
      {view.disclosure && <p>{t('public')}</p>}
      <ul className="divide-y">
        {view.versions.map((v) => (
          <li key={v.version} className="py-2">
            <strong>
              {t('edition', { number: v.version })} · {formatBytes(v.size)}
            </strong>
            <p>{v.effects.map((k) => evidence('effect.' + k)).join(' / ') || t('none')}</p>
          </li>
        ))}
      </ul>
      {view.limits.map((l) => (
        <p key={l.record}>
          {t('versions')} {l.versions.join(', ')} · {t('decision.' + l.facet)} ·{' '}
          {t('value.' + l.value)} · {l.record}
        </p>
      ))}
      {view.source === 'retention_review' ? (
        <RetentionReview view={view} busy={busy} submit={submit} />
      ) : exceptional ? (
        view.special ? (
          <SpecialDecision view={view} submit={submit} busy={busy} />
        ) : (
          <p role="alert">{t('changed')}</p>
        )
      ) : release && !active ? (
        <p role="alert">{t('changed')}</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (action && reason)
              void submit({
                action,
                reason,
                revision: view.revision,
                preview: view.preview,
                ...(value ? { value } : {}),
              })
          }}
        >
          {release ? (
            <p>{t('restoreOnly', { value: t('value.' + active!.value) })}</p>
          ) : (
            <label className="grid gap-1">
              {t('action')}
              <select
                className={field}
                value={action}
                onChange={(e) => {
                  choose(e.target.value as Regular)
                  set('')
                  select('')
                }}
                required
              >
                <option value="" disabled>
                  {t('choose')}
                </option>
                {['reading', 'purpose', 'disable', 'decline']
                  .filter((k) => !view.disclosure || ['disable', 'decline'].includes(k))
                  .map((k) => (
                    <option value={k} key={k}>
                      {t('decision.' + k)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!!choices.length && (
            <label className="grid gap-1">
              {t('range')}
              <select
                className={field}
                value={value}
                onChange={(e) => select(e.target.value)}
                required
              >
                <option value="" disabled>
                  {t('choose')}
                </option>
                {choices.map((k) => (
                  <option value={k} key={k}>
                    {t('value.' + k)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {action && (
            <>
              <label className="grid gap-1">
                {t('reason')}
                <select
                  className={field}
                  value={reason}
                  onChange={(e) => set(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    {t('choose')}
                  </option>
                  {reasons.map((k) => (
                    <option value={k} key={k}>
                      {basis.has(k) ? basis(k) : t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {t('versions')} {versions.join(', ')} · {t('scope.' + action)}
              </p>
              <button
                className={button}
                disabled={
                  busy ||
                  !reason ||
                  (!!choices.length && !value) ||
                  (!release && action !== 'decline' && blocked)
                }
              >
                {t('confirm', { action: t('decision.' + action) })}
              </button>
            </>
          )}
        </form>
      )}
      {!exceptional && view.source === 'restriction_review' && view.special && !view.disclosure && (
        <details
          onToggle={(e) => {
            if (e.currentTarget.open) {
              choose('')
              set('')
              select('')
            }
          }}
        >
          <summary className="cursor-pointer py-3 font-medium">
            {t('decision.request_special')}
          </summary>
          <SpecialDecision view={view} busy={busy} submit={submit} />
        </details>
      )}
    </>
  )
}
