'use client'

import { useState } from 'react'
import { useOrigin, type Scope, type Source } from '../api/origin'

import { identityField } from '@/lib/identity-field'

const btn = 'min-h-10 rounded-md border px-4 text-sm disabled:opacity-50'
const field = 'mt-1 block min-h-10 w-full rounded-md border bg-background px-2'
export function OriginPanel({ zh, ...scope }: Scope & { zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const state = useOrigin(scope)
  const { pending, problem, query, busy, result, check } = state
  const [side, setSide] = useState<'prior' | 'incoming'>('incoming')
  const [amend, setAmend] = useState(false)
  const outcomes = {
    new: t('另存独立发布', 'New publication'),
    forward: t('转发同版', 'Same revision'),
    correction: t('正式更正', 'Correction'),
    return: t('退回来源补证', 'Return for evidence'),
  }
  const messages = {
    unknown: t(
      '结果待核。请查回原操作，勿重复提交。',
      'Check the existing receipt before continuing.',
    ),
    storage: t('不能保留操作号，尚未提交。', 'Cannot retain the receipt number. Nothing was sent.'),
    invalid: t('请按来源规则核对证据及缺项。', 'Check the missing terms and evidence.'),
    changed: t(
      '未通过复核。请从原待办重新核对来源、修订与领办人。',
      'Reopen this case to check the source, revision and assignment.',
    ),
    unavailable: t(
      '暂未查到可见回执，请保留原操作号。',
      'No visible receipt. Keep the original number.',
    ),
  }
  const notice = problem && <p role="alert">{messages[problem]}</p>
  const name = (k: string) => identityField(k, zh)
  if (result)
    return (
      <section role="status" className="space-y-2 rounded-lg border p-4 wrap-anywhere">
        <h3>
          {t('已办结', 'Resolved')} · {outcomes[result.outcome]}
        </h3>
        <p>
          {t('事项', 'Case')} {result.case} · {t('修订', 'Revision')} {result.revision}
        </p>
        {result.material && (
          <p>
            {t('资料', 'Material')} {result.material} · v{result.version}
          </p>
        )}
        <p>
          {t('操作号', 'Receipt')} {result.operation}
        </p>
        <p>{t('原引用保持不变。', 'Existing citations remain unchanged.')}</p>
      </section>
    )
  if (pending || !scope.id)
    return (
      <details open={!!pending} className="min-w-0 text-sm">
        <summary className="min-h-9 cursor-pointer">
          {t('查回出处核对结果', 'Look up a source review')}
        </summary>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void state.lookup(String(new FormData(e.currentTarget).get('operation')).trim())
          }}
        >
          {pending && (
            <p className="wrap-anywhere">
              {t('结果待核，勿重交。操作号', 'Pending. Do not resubmit. Receipt')} {pending}
            </p>
          )}
          {notice}
          <label>
            {t('操作号', 'Receipt')}
            <input
              className={field}
              name="operation"
              key={pending ?? ''}
              defaultValue={pending ?? ''}
              required
              readOnly={!!pending}
            />
          </label>
          <button className={btn} disabled={busy}>
            {t('查回原操作', 'Look up receipt')}
          </button>
        </form>
      </details>
    )
  if (query.isError)
    return (
      <p role="alert">
        {t('请回到原待办重新核对分派及修订。', 'Reopen the assigned case to verify its revision.')}
      </p>
    )
  const review = check?.assessment.review ?? query.data
  if (!review) return <p role="status">{t('正在核对出处…', 'Checking sources…')}</p>
  const note: Record<string, string> = {
    unknown_rule: t(
      '尚无适用的身份规则。保留原件待核，或退回来源。',
      'No identity rule is available. Keep the evidence pending or return it to the source.',
    ),
    invalid_relation: t(
      '关联发布与本次编号或版本形态不符。',
      'Check the related publication and edition.',
    ),
    relation_unverified: t(
      '无法按发布方、编号、版本形态和修订查到有效原记录。',
      'No matching earlier publication by this issuer was verified.',
    ),
    conflicting_evidence: t(
      '同一修订的来源依据不一致。',
      'Conflicting evidence for the same revision.',
    ),
    conflicting_content: t(
      '同一来源修订的内容不同，保留两份证据。',
      'Different content for the same source revision. Both copies are retained.',
    ),
    handoff_conflict: t('同一交接号的内容或依据不同。', 'Conflicting delivery evidence.'),
    unconfirmed_change: t(
      '来源修订有变化，缺少明确的更正关系。',
      'The relationship between revisions is missing.',
    ),
    historic_evidence: t('历史资料缺少原始发布依据。', 'Earlier publication evidence is missing.'),
    identity_conflict: t(
      '发布编号与业务条件不一致。',
      'Publication identity conflicts with its terms.',
    ),
  }
  const card = (row: Source, at: typeof side) => (
    <section
      className={
        'min-w-0 rounded-md border p-3 wrap-anywhere ' + (side === at ? '' : 'hidden md:block')
      }
    >
      <h4 className="font-semibold">
        {at === 'prior' ? t('原记录', 'Prior record') : t('本次送达', 'This delivery')}
      </h4>
      <p>
        {row.name} {row.version && ' · v' + row.version}
      </p>
      <p>
        {row.channel} · {row.document}
      </p>
      <p>
        {t('交接号', 'Handoff')} {row.delivery}
      </p>
      <p>
        {t('来源证据', 'Evidence')} · {row.evidence || '—'}
      </p>
      <dl className="my-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {Array.from(new Set([...review.required, ...Object.keys(row.fields)])).map((k) => (
          <div className="contents" key={k}>
            <dt>{name(k)}</dt>
            <dd className="min-w-0">
              {k === 'related_kind' && row.fields[k] === 'erratum'
                ? t('另发勘误', 'Separate erratum')
                : k === 'related_kind' && row.fields[k] === 'replaces'
                  ? t('另行替代', 'Replacement')
                  : row.fields[k] || '—'}
              {at === 'incoming' &&
                review.normalized[k] &&
                review.normalized[k] !== row.fields[k] && (
                  <p>
                    {t('用于核对', 'Compared as')} · {review.normalized[k]}
                  </p>
                )}
            </dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>SHA-256 · {row.digest.slice(0, 12)}</summary>
        {row.digest}
      </details>
      {row.material && (
        <p>
          {t('原资料', 'Material')} {row.material} · {t('事实', 'Facts')} {row.facts} ·{' '}
          {t('有效引用', 'Active references')} {row.references} · {t('读取记录', 'Reads')}{' '}
          {row.reads}
        </p>
      )}
    </section>
  )
  return (
    <section className="space-y-3 text-sm wrap-anywhere">
      <h3 className="font-semibold">
        {t('版本与出处 · 核对是否同一份', 'Compare versions and sources')}
      </h3>
      <p>
        {review.rule}
        {review.kind !== review.rule && ' · ' + review.kind} · {t('规则修订', 'Rule revision')}{' '}
        {review.policy}
        {review.received_policy !== review.policy && (
          <>
            {' '}
            ·{' '}
            {t(
              '送达时采用第 ' + review.received_policy + ' 版',
              'Received under revision ' + review.received_policy,
            )}
          </>
        )}
      </p>
      {review.description && <p>{review.description}</p>}
      <p>
        {note[review.reason] ??
          t(
            '现有证据不足，原资料保持不变。',
            'Evidence is insufficient. Existing material remains unchanged.',
          )}
      </p>
      {review.missing.length > 0 && (
        <p>
          {t('缺少', 'Missing')} · {review.missing.map(name).join(' · ')}
        </p>
      )}
      {review.prior && (
        <div className="flex gap-2 md:hidden">
          {(['prior', 'incoming'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={btn}
              aria-pressed={side === k}
              onClick={() => setSide(k)}
            >
              {k === 'prior' ? t('看原记录', 'Prior record') : t('看本次送达', 'This delivery')}
            </button>
          ))}
        </div>
      )}
      <div className={review.prior ? 'grid gap-3 md:grid-cols-2' : ''}>
        {review.prior && card(review.prior, 'prior')}
        {card(review.incoming, 'incoming')}
      </div>
      {notice}
      {check ? (
        <div className="space-y-3 rounded-lg border p-4">
          <strong>
            {t('确认后', 'Proposed result')} · {outcomes[check.assessment.outcome]}
          </strong>
          {Object.entries(check.request.additions).map(([key, value]) => (
            <p key={key}>
              {name(key)} · {value}
            </p>
          ))}
          <p>
            {t('证据位置', 'Evidence location')} · {check.request.evidence}
          </p>
          <p>
            {t('处理理由', 'Reason')} · {check.request.reason}
          </p>
          <p>
            {t(
              '只办理这次送达。原引用、授权和费用保持不变。',
              'Only this delivery changes. Citations, rights and charges stay unchanged.',
            )}
          </p>
          <p>
            {t('操作号', 'Receipt')} {check.request.operation}
          </p>
          <button
            type="button"
            className={btn}
            disabled={busy}
            onClick={() => void state.confirm()}
          >
            {t('确认办理', 'Confirm decision')}
          </button>
          <button type="button" className={btn} disabled={busy} onClick={state.edit}>
            {t('取消预览', 'Cancel preview')}
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void state.preview(new FormData(e.currentTarget))
          }}
        >
          <fieldset className="max-w-xl space-y-3" disabled={busy}>
            <label>
              {t('处理方式', 'Action')}
              <select
                name="action"
                className={field}
                value={amend ? 'supplement' : 'return'}
                onChange={(e) => setAmend(e.target.value === 'supplement')}
              >
                <option value="return">{outcomes.return}</option>
                {review.can_supplement && (
                  <option value="supplement">
                    {t('补齐来源依据并重核', 'Supply evidence and reassess')}
                  </option>
                )}
              </select>
            </label>
            {amend &&
              review.missing.map((k) => (
                <label className="block" key={k}>
                  {name(k)}
                  <input name={k} className={field} required maxLength={200} />
                </label>
              ))}
            <label className="block">
              {t('证据位置', 'Evidence location')}
              <input className={field} required maxLength={500} name="evidence" />
            </label>
            <label className="block">
              {t('处理理由', 'Reason')}
              <textarea className={field} required maxLength={500} name="reason" />
            </label>
            <button className={btn}>{t('预览处理结果', 'Preview decision')}</button>
          </fieldset>
        </form>
      )}
    </section>
  )
}
