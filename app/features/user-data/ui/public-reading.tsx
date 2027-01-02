'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import type { Actor } from '@/contracts/access-review'
import type { Detail, PublicRead } from '@/contracts/governed-editions'
import { usePublicReading } from '../api/governed-editions'

const button = 'min-h-11 rounded-md border px-3 text-sm disabled:opacity-50'

export function PublicReading({
  user,
  item,
  offline,
  refresh,
}: {
  user: Actor
  item: Detail
  offline: boolean
  refresh: () => Promise<unknown>
}) {
  const t = useTranslations('userData.records')
  const pages = useTranslations('userData.pages')
  const edition = item.record.edition
  const read = usePublicReading(user, edition)
  const params = useSearchParams()
  const [op, find] = useState(params.get('read') ?? '')
  const [display, show] = useState(false)
  const allowed = item.read_access === 'view'
  const choices: PublicRead[] = allowed ? [{ pin: edition, field: 'original', part: 0 }] : []
  for (const r of item.readings) {
    if (r.pin && (r.kind === 'table' || r.kind === 'text' || r.kind === 'pages'))
      choices.push({ pin: r.pin, field: r.kind, part: 0 })
  }
  const proof = read.receipt
  const verified = proof?.operation
  useEffect(() => {
    if (verified || read.failure === 'invalid' || read.failure === 'changed') void refresh()
  }, [verified, read.failure, refresh])
  const current = proof?.edition === edition
  const approved =
    current && allowed && choices.some((c) => c.pin === proof.pin && c.field === proof.field)
  if (display && (offline || (proof && !approved))) show(false)
  const locked = offline || read.busy || !!read.pending
  function part({ field, pin, part }: PublicRead) {
    show(true)
    void read.send(
      { field, pin, part },
      (r) =>
        r.edition === edition &&
        r.pin === pin &&
        r.field === field &&
        r.part === part &&
        !!r.content,
    )
  }
  if (offline)
    return (
      <aside>
        {proof && current ? (
          <>
            <p>
              {t('readId')} · {proof.operation}
            </p>
            <p>{t('checked')}</p>
          </>
        ) : (
          read.pending
        )}
      </aside>
    )
  if (read.failure === 'denied') return <p role="alert">{t('denied')}</p>
  return (
    <section className="min-w-0 space-y-3 rounded-lg border p-4 text-sm">
      <h2 className="font-semibold">{t('read')}</h2>
      <p>{t(allowed ? 'pin' : 'receiptOnly')}</p>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <button
            className={button}
            disabled={locked}
            key={choice.field}
            onClick={() => part(choice)}
          >
            {t(choice.field)}
          </button>
        ))}
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          show(false)
          void read.lookup(read.pending || op.trim())
        }}
      >
        <label className="max-w-full flex-auto">
          {t('readId')}
          <input
            className="bg-background block min-h-11 w-full rounded-md border px-2"
            value={read.pending || op}
            readOnly={!!read.pending}
            onChange={(e) => find(e.target.value)}
          />
        </label>
        <button className={button} disabled={read.busy || !(read.pending || op.trim())}>
          {t('lookup')}
        </button>
      </form>
      {read.pending && (
        <p className="break-all">
          {t('readId')} · {read.pending}
        </p>
      )}
      {read.failure && <p role="alert">{t(read.failure)}</p>}
      {proof && (
        <>
          <p role="status" className="break-all">
            {t('readId')} · {proof.operation}
          </p>
          {current ? (
            <>
              <p>
                {t(proof.field)} · {t('part', { part: proof.part + 1 })}
              </p>
              {approved && display && proof.content ? (
                <>
                  <pre className="bg-muted max-h-80 overflow-auto rounded p-3 [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {proof.content}
                  </pre>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={button}
                      disabled={locked || proof.part === 0}
                      onClick={() => part({ ...proof, part: proof.part - 1 })}
                    >
                      {pages('previous')}
                    </button>
                    <button
                      className={button}
                      disabled={locked || !proof.more}
                      onClick={() => part({ ...proof, part: proof.part + 1 })}
                    >
                      {pages('next')}
                    </button>
                    <button className={button} onClick={() => show(false)}>
                      {t('closed')}
                    </button>
                  </div>
                </>
              ) : (
                <p>{t('checked')}</p>
              )}
            </>
          ) : (
            <p role="alert">{t('changed')}</p>
          )}
        </>
      )}
    </section>
  )
}
