'use client'
import { useState } from 'react'
import { useHistory } from '../api/contributions'
import { useFormatter, useTranslations } from 'next-intl'
import { z } from 'zod'
import { closed, type State, type Result } from '@/contracts/contribution-review'
import { OpinionText } from '@/components/common/contribution-copy'
import type { Row } from '../model/desk'

export const button =
  'min-h-11 rounded-md border bg-background px-3 py-2 text-sm hover:bg-muted disabled:opacity-50'
export const input = 'min-h-11 w-full rounded-md border bg-background px-3 py-2 text-base'

export function FilingCard({ row }: { row: Row }): React.JSX.Element | null {
  const t = useTranslations('contributionReview')
  const format = useFormatter()
  if (!row.filing) return null
  const card = row.filing
  return (
    <div className="space-y-1 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-medium">{card.title}</h3>
      <p>
        {card.signature || t('anonymous')} · {card.media || t('words')}
      </p>
      <p>
        {t(row.assigned ? 'assigned' : 'available')} · {t('pending')}
      </p>
      <p>
        {t('received', {
          date: format.dateTime(new Date(row.received_at), {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        })}
      </p>
      <p>{t('application', { id: card.application })}</p>
    </div>
  )
}

export function ReviewReceipt({ receipt }: { receipt: Result }): React.JSX.Element {
  const t = useTranslations('contributionReview')
  const format = useFormatter()
  return (
    <section
      aria-label={t('receipt')}
      className="space-y-2 rounded-lg border p-4 text-sm [overflow-wrap:anywhere]"
    >
      <h3 className="font-semibold">
        {t('receipt')} ·{' '}
        {format.dateTime(new Date(receipt.at), { dateStyle: 'medium', timeStyle: 'short' })}
      </h3>
      <p>
        {t('application', { id: receipt.application })} ·{' '}
        {t('submission', { revision: receipt.submission })}
      </p>
      <p>{t('operation', { id: receipt.operation })}</p>
      <p className="text-xs">SHA-256 {receipt.digest}</p>
      <OpinionText value={receipt} />
      <p>{t('expected.' + receipt.action)}</p>
    </section>
  )
}

type Lookup = { lookup: (id: string) => Promise<void>; busy: boolean }
export function Lookup({
  pending,
  busy,
  lookup,
}: Lookup & { pending: string | null }): React.JSX.Element {
  const t = useTranslations('contributionReview')
  const [invalid, set] = useState(false)
  const ref =
    typeof window === 'undefined'
      ? null
      : new URL(window.location.href).searchParams.get('contributionDecision')
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const id = z
          .uuid()
          .safeParse(pending ?? String(new FormData(e.currentTarget).get('id')).trim())
        set(!id.success)
        if (id.success) void lookup(id.data)
      }}
    >
      {pending ? (
        <p role="status" className="text-sm [overflow-wrap:anywhere]">
          {t('pendingId', { id: pending })}
        </p>
      ) : (
        <label className="min-w-0 flex-1 text-sm">
          {t('number')}
          <input name="id" required autoComplete="off" defaultValue={ref ?? ''} className={input} />
        </label>
      )}
      <button type="submit" className={button} disabled={busy}>
        {t('lookup')}
      </button>
      {invalid && <p role="alert">{t('error.invalid')}</p>}
    </form>
  )
}

export function Archive({ actor, lookup, busy }: Lookup & { actor: string }): React.JSX.Element {
  const t = useTranslations('contributionReview')
  const format = useFormatter()
  const [state, set] = useState<State>()
  const [after, page] = useState<string>()
  const q = useHistory(actor, state, after)
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          aria-pressed={!state}
          onClick={() => set(undefined)}
        >
          {t('pending')}
        </button>
        {closed.options.map((key) => (
          <button
            type="button"
            key={key}
            className={button}
            aria-pressed={key === state}
            onClick={() => {
              page(undefined)
              set(key)
            }}
          >
            {t('state.' + key)}
          </button>
        ))}
      </div>
      {state && (
        <section aria-label={t('handled')} className="space-y-3 rounded-lg border p-4">
          <h3 className="font-medium">
            {t('handled')} · {t('state.' + state)}
          </h3>
          {q.isError ? (
            <p role="alert">
              {t('failed')}{' '}
              <button className={button} onClick={() => void q.refetch()}>
                {t('refresh')}
              </button>
            </p>
          ) : !q.data ? (
            <p role="status">{t('loading')}</p>
          ) : (
            <>
              {!q.data.items.length && <p>{t('empty')}</p>}
              <ul className="divide-y">
                {q.data.items.map((row) => (
                  <li key={row.application} className="space-y-1 py-3 [overflow-wrap:anywhere]">
                    <p className="font-medium">
                      {row.title} · {t('version', { version: row.version })}
                    </p>
                    <p>
                      {row.signature || t('anonymous')} · {row.media || t('words')}
                    </p>
                    <p>
                      {t('received', {
                        date: format.dateTime(new Date(row.received), {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }),
                      })}
                    </p>
                    <p>{t('application', { id: row.application })}</p>
                    {row.event && (
                      <p>
                        {t(state === 'withdrawn' ? 'stopped' : 'waiting', { event: row.event })}
                      </p>
                    )}
                    {row.operation && (
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => void lookup(row.operation!)}
                      >
                        {t('receipt')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {q.data.after && (
                <button className={button} onClick={() => page(q.data.after ?? undefined)}>
                  {t('next')}
                </button>
              )}
              {after && (
                <button className={button} onClick={() => page(undefined)}>
                  {t('first')}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
