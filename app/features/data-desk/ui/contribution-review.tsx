'use client'
import { useRef, useState } from 'react'
import { fetchAttachment, useContributionReview, type Submit } from '../api/contributions'
import { useTranslations } from 'next-intl'
import { ReviewFacts, SubmittedCopies } from '@/components/common/contribution-copy'
import { fields, opinion, type Opinion } from '@/contracts/contribution-copy'
import { type Review } from '@/contracts/contribution-review'
import { downloadBlob } from '@/lib/download'
import type { Identity, Row } from '../model/desk'
import { Archive, Lookup, ReviewReceipt, button, input } from './contribution-history'

function AttachedFile({ row }: { row: Review }): React.JSX.Element | null {
  const t = useTranslations('contributionReview')
  const file = row.disclosure.attachment
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [receipt, set] = useState<string>()
  if (!file) return null
  async function open(): Promise<void> {
    if (!file || lock.current) return
    lock.current = true
    setBusy(true)
    setError(false)
    try {
      const { content, id } = await fetchAttachment(row)
      const ext =
        file.media === 'application/pdf'
          ? 'pdf'
          : file.media.startsWith('text/')
            ? 'txt'
            : file.media === 'application/vnd.ms-excel'
              ? 'xls'
              : 'xlsx'
      downloadBlob(
        new Blob([content], { type: 'application/octet-stream' }),
        'review-v' + row.version + '.' + ext,
      )
      set(id)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  return (
    <div className="space-y-1 text-sm">
      <button type="button" className={button} disabled={busy} onClick={() => void open()}>
        {t('attachment')}
      </button>
      {error && <p role="alert">{t('noFile')}</p>}
      {receipt && <p role="status">{t('read', { id: receipt })}</p>}
    </div>
  )
}

function Form({
  row,
  submit,
  busy,
}: {
  row: Review
  submit: Submit
  busy: boolean
}): React.JSX.Element {
  const t = useTranslations('contributionReview')
  const labels = useTranslations('contributionCopy')
  const [selected, choose] = useState<Opinion['action']>()
  const [invalid, setInvalid] = useState(false)
  const [check, preview] = useState<Opinion>()
  const blocked = !!row.missing.length
  return (
    <section className="space-y-4">
      <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
        <p>
          {t('application', { id: row.application })} ·{' '}
          {t('submission', { revision: row.submission })}
        </p>
        <p>{t('duplicates', { count: row.duplicates })}</p>
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SubmittedCopies value={row}>{!blocked && <AttachedFile row={row} />}</SubmittedCopies>
        <ReviewFacts value={row} />
      </div>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const result = opinion.safeParse({
            action: selected,
            reason: String(data.get('reason')).trim(),
            fields: data.getAll('field'),
            materials: String(data.get('materials') ?? '').trim(),
          })
          const value = result.data
          if (
            !value ||
            (value.action === 'approve' && blocked) ||
            (value.action === 'return' && (!value.fields.length || !value.materials))
          ) {
            setInvalid(true)
            return
          }
          setInvalid(false)
          preview(value)
        }}
      >
        <fieldset className="min-w-0 space-y-3" disabled={busy || !!check}>
          <legend className="font-medium">{t('decision')}</legend>
          <div className="flex flex-wrap gap-3">
            {opinion.shape.action.options.map((a) => (
              <label key={a} className="flex min-h-11 items-center gap-2">
                <input
                  className="size-5"
                  type="radio"
                  name="decision"
                  checked={a === selected}
                  disabled={a === 'approve' && blocked}
                  onChange={() => choose(a)}
                />
                {t('choice.' + a)}
              </label>
            ))}
          </div>
          {selected === 'return' && (
            <>
              <fieldset className="min-w-0">
                <legend>{t('correct')}</legend>
                <div className="flex flex-wrap gap-x-4">
                  {fields.options.map((k) => (
                    <label className="flex min-h-11 items-center gap-2" key={k}>
                      <input type="checkbox" className="size-5" name="field" value={k} />
                      {labels('field.' + k)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                {t('allowed')}
                <textarea name="materials" required maxLength={500} className={input} />
              </label>
            </>
          )}
          <label className="block">
            {t('reason')}
            <textarea required maxLength={600} name="reason" className={input} />
          </label>
          {!check && (
            <button className={button} type="submit" disabled={!selected}>
              {t('check')}
            </button>
          )}
        </fieldset>
        {invalid && <p role="alert">{t('needs')}</p>}
      </form>
      {check && (
        <div className="space-y-3 rounded-lg border p-3">
          <p>{t('expected.' + check.action)}</p>
          <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{check.reason}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={button + ' bg-primary text-primary-foreground hover:bg-primary/90'}
              disabled={busy}
              onClick={() =>
                void submit(
                  {
                    ...check,
                    revision: row.revision,
                    submission: row.submission,
                    preview: row.preview,
                  },
                  (reply) =>
                    reply.case === row.case &&
                    reply.application === row.application &&
                    reply.submission === row.submission &&
                    reply.digest === row.digest &&
                    reply.action === check.action &&
                    reply.reason === check.reason &&
                    reply.materials === check.materials &&
                    reply.fields.join() === check.fields.join(),
                )
              }
            >
              {t('confirm.' + check.action)}
            </button>
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() => preview(undefined)}
            >
              {t('back')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export function ContributionPanel({
  user,
  target,
}: {
  user: Identity
  target?: Row
}): React.JSX.Element {
  const t = useTranslations('contributionReview')
  const { current, stop, save } = useContributionReview(user, target)
  return (
    <section className="min-w-0 space-y-4" aria-label={t('title')}>
      {!target && <h2 className="font-semibold">{t('title')}</h2>}
      {save.failure && <p role="alert">{t('error.' + save.failure)}</p>}
      {save.failure !== 'denied' && (!target || save.pending) && <Lookup {...save} />}
      {save.receipt && <ReviewReceipt receipt={save.receipt} />}
      {!target && !save.pending && save.failure !== 'denied' && (
        <Archive actor={user.actor} {...save} />
      )}
      {target &&
        !stop &&
        (current.isError ? (
          <p role="alert">
            {t('failed')}{' '}
            <button className={button} onClick={() => void current.refetch()}>
              {t('refresh')}
            </button>
          </p>
        ) : current.data ? (
          <Form key={current.data.preview} row={current.data} submit={save.send} busy={save.busy} />
        ) : (
          <p role="status">{t('loading')}</p>
        ))}
    </section>
  )
}
