'use client'

import { useState } from 'react'
import { useNow, useTranslations } from 'next-intl'
import {
  reference,
  type Command,
  type Effect,
  type Mandate,
  type Review,
} from '@/contracts/disposal'
import { DisposalSteps, Moment } from '@/components/common/disposal-steps'

const field =
  'grid min-w-0 gap-1 [&_input]:min-h-11 [&_input]:min-w-0 [&_input]:rounded-md [&_input]:border [&_input]:px-2 [&_select]:min-h-11 [&_select]:min-w-0 [&_select]:rounded-md [&_select]:border [&_select]:bg-background'

export function Terms({ term, title }: { term: Mandate; title: string }) {
  const t = useTranslations('userData.disposal')
  const e = useTranslations('disposalEvidence')
  return (
    <dl className="bg-muted space-y-1 rounded-md p-3">
      <dt className="font-medium">{title}</dt>
      <dd>{term.operation}</dd>
      <dt>{t('authority')}</dt>
      <dd>{term.authority}</dd>
      <dt>{t('range')}</dt>
      <dd>{e('scope.' + term.effect)}</dd>
      <dt>{t('until')}</dt>
      <dd>
        <Moment value={term.until} />
      </dd>
    </dl>
  )
}

export function SpecialDecision({
  view,
  busy,
  submit,
}: {
  view: Review
  busy: boolean
  submit: (body: Command) => Promise<void>
}) {
  const t = useTranslations('userData.disposal')
  const e = useTranslations('disposalEvidence')
  const [effect, choose] = useState<Effect | ''>('')
  const [until, limit] = useState('')
  const [authority, refer] = useState('')
  const [reason, explain] = useState('')
  const [confirmed, confirm] = useState(false)
  const now = useNow({ updateInterval: 1000 }).getTime()
  const info = view.special
  if (!info) return null
  const { plan, application, approval, changed } = info
  const renewal = info.remaining.length > 0
  const stage =
    view.source === 'restriction_review'
      ? 'request_special'
      : view.source === 'special_review'
        ? 'approve'
        : renewal
          ? 'resume'
          : 'execute'
  const approved = approval ?? application
  const verifying = stage === 'approve'
  const applying = stage === 'request_special'
  const executing = stage === 'execute' || stage === 'resume'
  if (
    (!applying && !application) ||
    (executing && !approval) ||
    plan.version !== view.version ||
    view.disclosure
  )
    return <p role="alert">{t('changed')}</p>
  const cutoff = approved ? Date.parse(approved.until) : null
  const expiry = until ? Date.parse(until + '+08:00') : verifying ? cutoff : null
  const tooLate = !!cutoff && cutoff <= now
  const allowed = !changed && !tooLate && plan.effect !== 'review'
  const within = expiry && expiry > now && (!cutoff || expiry <= cutoff)
  const erase = plan.effect === 'erase' && (!approved || approved.effect === 'erase')
  const valid = executing
    ? confirmed
    : !!effect &&
      (effect === 'release' || erase) &&
      !!within &&
      (verifying || reference.safeParse(authority.trim()).success)
  const common = { revision: view.revision, preview: view.preview }
  return (
    <section aria-label={t('exceptional')} className="space-y-3 border-t pt-3">
      <h4 className="font-semibold">
        {t('exceptional')} · {e('version', { version: plan.version })}
      </h4>
      {application && <Terms term={application} title={t('application')} />}
      {approval && <Terms term={approval} title={t('approval')} />}
      <p>
        {t('verifiedImpact')} · {e('scope.' + plan.effect)}
      </p>
      <p>{t('independent')}</p>
      {renewal && (
        <>
          <p role="status">{t('remaining')}</p>
          <DisposalSteps steps={info.remaining} />
        </>
      )}
      {allowed ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!valid || busy) return
            if (executing && approval) {
              void submit({
                ...common,
                action: stage,
                reason: 'confirmed',
                approval: approval.operation,
              })
            } else if (effect && expiry && within) {
              const end = until ? new Date(expiry).toISOString() : application?.until
              if (!end) return
              if (applying)
                void submit({
                  ...common,
                  action: 'request_special',
                  reason: 'privacy',
                  effect,
                  authority: authority.trim(),
                  until: end,
                })
              else if (application)
                void submit({
                  ...common,
                  action: 'approve',
                  reason:
                    effect !== application.effect || expiry !== cutoff ? 'narrowed' : 'verified',
                  application: application.operation,
                  effect,
                  until: end,
                })
            }
          }}
        >
          {applying && (
            <label className={field}>
              {t('authority')}
              <input
                value={authority}
                maxLength={96}
                onChange={(v) => refer(v.target.value)}
                autoComplete="off"
                required
              />
              <span className="text-muted-foreground text-xs">{t('authorityHint')}</span>
            </label>
          )}
          {executing ? (
            <label className="flex min-h-11 items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0"
                checked={confirmed}
                onChange={(v) => confirm(v.target.checked)}
                required
              />
              <span>{t('commit', { edition: plan.version })}</span>
            </label>
          ) : (
            <>
              <label className={field}>
                {t('range')}
                <select value={effect} onChange={(v) => choose(v.target.value as Effect)} required>
                  <option disabled value="">
                    {t('choose')}
                  </option>
                  {(!renewal || plan.effect === 'release') && (
                    <option value="release">{e('scope.release')}</option>
                  )}
                  {erase && <option value="erase">{e('scope.erase')}</option>}
                </select>
              </label>
              <label className={field}>
                {t(verifying ? 'shorten' : 'until')}
                <input
                  type="datetime-local"
                  value={until}
                  onChange={(v) => limit(v.target.value)}
                  required={applying}
                />
              </label>
              {until && !within && <p role="alert">{t('badTime')}</p>}
            </>
          )}
          {(executing ? approval?.effect : effect) === 'erase' && (
            <p className="text-destructive font-medium">{t('irreversible')}</p>
          )}
          <button
            type="submit"
            className="min-h-11 rounded-md border px-3 disabled:opacity-50"
            disabled={busy || !valid}
          >
            {t('confirm', { action: t('decision.' + stage) })}
          </button>
        </form>
      ) : (
        <p role="alert">{t(tooLate ? 'expired' : 'changed')}</p>
      )}
      {!applying && (
        <form
          className="grid gap-2 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (reason && !busy) void submit({ ...common, action: 'return_special', reason })
          }}
        >
          <label className={field}>
            {t('returnReason')}
            <select value={reason} onChange={(v) => explain(v.target.value)} required>
              <option value="" disabled>
                {t('choose')}
              </option>
              {['insufficient', 'changed', 'expired'].map((k) => (
                <option key={k} value={k}>
                  {t('return.' + k)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-md border px-3 disabled:opacity-50"
            disabled={!reason || busy}
          >
            {t('decision.return_special')}
          </button>
        </form>
      )}
    </section>
  )
}
