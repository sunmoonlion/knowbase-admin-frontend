'use client'

import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { z } from 'zod'
import {
  decision,
  intervention,
  bases,
  receipt,
  type Decision,
  reasons,
  outcomes,
  type Case,
} from '@/contracts/access-review'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { randomUUID } from '@/lib/browser/random-uuid'

const button = 'min-h-11 rounded-md border px-3 disabled:opacity-50'
type Props = {
  target: Case
  mode: 'refer' | 'resolve' | 'intervene'
  children?: (action: ReactNode) => ReactNode
}
export function InterventionEntry({ target }: { target: Case }) {
  const t = useTranslations('userData.accessReviews')
  const [open, set] = useState(false)
  return open ? (
    <AccessDecision mode="intervene" target={target} />
  ) : (
    <button className={button} onClick={() => set(true)}>
      {t('intervention')}
    </button>
  )
}

export function AccessDecision({ target, mode, children }: Props) {
  const { actor, csrf, id, revision } = target
  const t = useTranslations('userData.accessReviews')
  const refer = mode !== 'resolve'
  const limit = mode === 'intervene'
  const schema = limit ? intervention : decision
  const path =
    '/api/admin/v1/user-data/' +
    (refer
      ? 'cases/' + id + (limit ? '/interventions' : '/access-reviews')
      : 'access-reviews/' + id + '/resolution')
  const key = [mode, actor, id, revision].join('/')
  const lock = useRef(false)
  const [operation, setOp] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [saved, save] = useState<Decision>()
  const [busy, disable] = useState(false)
  const [error, fail] = useState<'failed' | 'storage' | 'pending'>()
  function checked(receipt: Decision, op: string | null) {
    if (
      (op && receipt.operation !== op) ||
      receipt.revision !== revision ||
      ('origin' in receipt ? !refer || receipt.origin !== id : refer || receipt.case !== id)
    )
      throw new Error('Incorrect receipt')
    return receipt
  }
  const query = useQuery({
    queryKey: ['access-decision', key, operation],
    gcTime: 0,
    retry: false,
    enabled: !busy && (refer || !!operation),
    queryFn: async () => {
      if (!refer && operation) return checked(await lookupReport(operation), operation)
      const params = new URLSearchParams()
      if (refer) params.set('revision', String(revision))
      if (operation) params.set('operation', z.uuid().parse(operation))
      const data = await readJson<Decision | null>(schema.nullable(), path + '?' + params)
      if (operation && !data) throw new Error()
      return data ? checked(data, operation) : null
    },
  })
  async function submit(value: string) {
    if (lock.current || saved || operation || query.data || query.isError) return
    lock.current = true
    disable(true)
    const op = randomUUID()
    try {
      try {
        sessionStorage.setItem(key, op)
      } catch {
        fail('storage')
        return
      }
      setOp(op)
      const body = { operation: op, revision, ...(refer ? { reason: value } : { outcome: value }) }
      const data = checked(
        schema.parse(await requestJson<unknown>(path, { method: 'POST', csrfToken: csrf, body })),
        op,
      )
      if (('origin' in data ? data.reason : data.outcome) !== value) throw new Error()
      save(data)
      fail(undefined)
    } catch (e) {
      if (e instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(e.status)) {
        sessionStorage.removeItem(key)
        setOp(null)
        fail('failed')
      } else fail('pending')
    } finally {
      lock.current = false
      disable(false)
    }
  }
  const denied =
    query.error instanceof AdminReadError && [401, 403, 404].includes(query.error.status ?? 0)
  if (denied || error === 'failed') return <p role="alert">{t('failed')}</p>
  if (busy || (!saved && query.isLoading)) return <p role="status">{t('loading')}</p>
  const proof = query.data ?? saved
  const refresh = (
    <button
      type="button"
      className={button}
      disabled={query.isFetching}
      onClick={() => void query.refetch()}
    >
      {t('refresh')}
    </button>
  )
  if (proof)
    return (
      <section className="space-y-2 rounded-md border p-3 text-sm [overflow-wrap:anywhere]">
        <Proof proof={proof} />
        {query.isError && <p role="alert">{t('unavailable')}</p>}
        {refresh}
      </section>
    )
  if (operation || query.isError)
    return (
      <div className="space-y-2 [overflow-wrap:anywhere]">
        <p role="alert">{operation ? t('pending') + ' ' + operation : t('failed')}</p>
        {refresh}
      </div>
    )
  const form = (
    <form
      className="space-y-3 rounded-md border p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        const value = new FormData(e.currentTarget).get('choice')
        if (value) void submit(String(value))
      }}
    >
      <h3 className="font-medium">{t(limit ? 'intervention' : refer ? 'request' : 'review')}</h3>
      <p>{t(limit ? 'reviewScope' : refer ? 'scope' : 'handback')}</p>
      <label className="grid gap-1">
        {t(limit ? 'interventionReason' : refer ? 'reason' : 'outcome')}
        <select
          required
          className="bg-background min-h-11 rounded-md border px-2"
          name="choice"
          defaultValue=""
        >
          <option value="" disabled>
            {t('choose')}
          </option>
          {(limit ? bases : refer ? reasons : outcomes).map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </label>
      {error === 'storage' && <p role="alert">{t('storage')}</p>}
      <button type="submit" className={button} disabled={query.isFetching}>
        {t(limit ? 'sendReview' : refer ? 'submit' : 'complete')}
      </button>
    </form>
  )
  return children ? children(form) : form
}

async function lookupReport(operation: string) {
  const value = await readJson(
    receipt,
    '/api/admin/v1/user-data/access-reviews/resolution?operation=' + z.uuid().parse(operation),
  )
  if (value.operation !== operation) throw new Error('Incorrect receipt')
  return value
}

function Proof({ proof }: { proof: Decision }) {
  const t = useTranslations('userData.accessReviews')
  const format = useFormatter()
  const restricted = 'origin' in proof && bases.some((b) => b === proof.reason)
  return (
    <>
      <p role="status">
        {t('origin' in proof ? (restricted ? 'reviewSent' : 'sent') : 'returned')} ·{' '}
        {format.dateTime(new Date(proof.at), { dateStyle: 'medium', timeStyle: 'medium' })}
      </p>
      <p>
        {t('case')} {proof.case}
      </p>
      <p>
        {t('operation')} {proof.operation}
      </p>
      {'origin' in proof && (
        <p>
          {t(restricted ? 'interventionReason' : 'reason')} {t(proof.reason)}
        </p>
      )}
      <p>{proof.outcome ? t(proof.outcome) : t(restricted ? 'awaitDecision' : 'awaiting')}</p>
    </>
  )
}

export function ReportLookup({ actor }: { actor: string }) {
  const t = useTranslations('userData.accessReviews')
  const [op, lookup] = useState('')
  const query = useQuery({
    queryKey: ['find-report', actor, op],
    gcTime: 0,
    retry: false,
    enabled: !!op,
    queryFn: () => lookupReport(op),
  })
  const denied =
    query.error instanceof AdminReadError && [401, 403, 404].includes(query.error.status ?? 0)
  return (
    <form
      className="space-y-2 text-sm [overflow-wrap:anywhere]"
      onSubmit={(ev) => {
        ev.preventDefault()
        const value = String(new FormData(ev.currentTarget).get('operation') ?? '').trim()
        if (op === value) void query.refetch()
        else lookup(value)
      }}
    >
      <label className="grid gap-1">
        {t('operation')}
        <input
          name="operation"
          required
          autoComplete="off"
          maxLength={36}
          className="bg-background min-h-11 w-full min-w-0 rounded-md border px-2"
          onChange={() => lookup('')}
        />
      </label>
      <button type="submit" className={button} disabled={query.isFetching}>
        {t('lookup')}
      </button>
      {query.data && !denied && <Proof proof={query.data} />}
      {query.isError && <p role="alert">{t(query.data && !denied ? 'unavailable' : 'failed')}</p>}
    </form>
  )
}
