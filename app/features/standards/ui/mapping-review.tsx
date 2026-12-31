import { useEffect, useState } from 'react'
import {
  impact,
  type Review,
  type Publication,
  type Impact,
  type Draft,
  type Trial,
} from '@/contracts/standards'
import { denied, useStandard, type Work } from '../api/standards'

type Props = { draft: Draft; trial: Trial; work: Work; zh: boolean }
const warnings = {
  unverified: [
    '独立复核资格未核实，请联系有权人员核对或改派。',
    'An independent reviewer could not be verified. Check eligibility or reassign.',
  ],
  unavailable: [
    '资格核验暂不可用，稍后重新核对。',
    'Eligibility check unavailable. Check again later.',
  ],
  ineligible: [
    '起草或试算经办人不能批准本人参与的映射。',
    'A participant in this change cannot approve it.',
  ],
  read_only: ['当前仅可核对影响范围。', 'View only.'],
}

export function ReviewResult({ value, zh }: { value: Review | Publication; zh: boolean }) {
  return (
    <div className="space-y-1 break-words">
      <p>{value.reason}</p>
      <p>
        {zh ? '影响资料版本数' : 'Affected versions'} · {value.total}
      </p>
      <p>
        {zh ? '试算号' : 'Trial'} · <code>{value.trial}</code>
      </p>
      <p>
        {zh ? '清单摘要' : 'Scope digest'} · <code className="break-all">{value.scope}</code>
      </p>
    </div>
  )
}

function Decision({ data, work, zh }: { data: Impact; work: Work; zh: boolean }) {
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  const { draft, version, base, trial, digest, scope } = data
  const release = data.can_publish && data.review?.accept
  const locked = work.busy || !!work.outstanding || !reason.trim() || !checked
  function decide(accept: boolean) {
    if (locked) return
    if (release && data.review) {
      void work.send({
        kind: 'release',
        data: {
          draft,
          version,
          base,
          trial,
          digest,
          scope,
          reason: reason.trim(),
          review: data.review.operation,
        },
      })
      return
    }
    void work.send({
      kind: 'review',
      data: { draft, version, base, trial, digest, scope, reason: reason.trim(), accept },
    })
  }
  return (
    <div className="space-y-3">
      <label className="schema-field min-w-0">
        {release
          ? zh
            ? '发布依据'
            : 'Publication rationale'
          : zh
            ? '复核依据'
            : 'Review rationale'}
        <textarea
          required
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
        />
        {release
          ? zh
            ? '已核对复核号、通过的试算与全部影响范围'
            : 'I have checked the review ID, successful trial and all affected versions'
          : zh
            ? '已核对本版试算与全部影响范围'
            : 'I have checked this trial and all affected versions'}
      </label>
      <div className="reference-actions">
        {!release && (
          <button
            type="button"
            className="secondary-button"
            disabled={locked}
            onClick={() => decide(false)}
          >
            {zh ? '退回修订' : 'Return for changes'}
          </button>
        )}
        <button
          type="button"
          className="primary-button"
          disabled={locked}
          onClick={() => decide(true)}
        >
          {release
            ? zh
              ? '发布并分批重算'
              : 'Publish and recalculate in batches'
            : zh
              ? '同意映射'
              : 'Accept mapping'}
        </button>
      </div>
      <p>
        {release
          ? zh
            ? '新公开披露会按新规则计算。现有表格逐项通过质检后才切换。'
            : 'New disclosures will use this rule. Existing results change only after each table passes checks.'
          : zh
            ? '复核只记录意见，正式取数保持原样。'
            : 'This decision records the review. Published values stay unchanged.'}
      </p>
    </div>
  )
}

function Affected({ draft, trial, work, zh }: Props) {
  const [page, setPage] = useState({ offset: 0, scope: '' })
  const { data, error, refetch, isFetching } = useStandard(
    work.actor,
    'impact/' + draft.draft + '?offset=' + page.offset,
    impact,
  )
  const { close } = work
  useEffect(() => {
    if (denied(error)) close()
  }, [error, close])
  if (denied(error)) return null
  if (error)
    return (
      <div role="alert">
        {zh
          ? '当前影响清单不可用，请重查试算和原行。'
          : 'Scope unavailable. Check the trial and source again.'}
        <button type="button" className="secondary-button" onClick={() => void refetch()}>
          {zh ? '重查清单' : 'Reload scope'}
        </button>
      </div>
    )
  if (!data || isFetching)
    return (
      <p role="status">
        {zh ? '正在核对试算和影响范围…' : 'Checking trial and affected versions…'}
      </p>
    )
  if (
    data.trial !== trial.operation ||
    data.draft !== draft.draft ||
    data.digest !== draft.digest ||
    data.base !== draft.base ||
    data.version !== draft.version
  )
    return (
      <p role="alert">
        {zh
          ? '试算或草稿已变更，请重新打开原行。'
          : 'The trial or draft changed. Reopen the source.'}
      </p>
    )
  if ((page.scope && page.scope !== data.scope) || !data.items.length)
    return (
      <div role="alert">
        {zh
          ? '资料版或范围已变更，请从头核对。'
          : 'The affected versions changed. Check again from the start.'}
        <button
          className="secondary-button"
          type="button"
          onClick={() => setPage({ offset: 0, scope: '' })}
        >
          {zh ? '回到首项' : 'First item'}
        </button>
      </div>
    )
  const last = page.offset + data.items.length
  return (
    <section
      aria-label={zh ? '影响清单' : 'Affected versions'}
      className="space-y-3 rounded-lg border p-3"
    >
      <h4 className="font-semibold">
        {zh ? '影响资料版本数' : 'Affected versions'} · {data.total}
      </h4>
      <p>
        {zh ? '试算号' : 'Trial'} · <code>{data.trial}</code>
      </p>
      <p>
        {zh ? '清单摘要' : 'Scope digest'} · <code className="break-all">{data.scope}</code>
      </p>
      <ol className="grid min-w-0 gap-3 lg:grid-cols-2">
        {data.items.map((item) => (
          <li key={item.material + ':' + item.version} className="min-w-0 space-y-1 border-t pt-2">
            <p className="font-medium break-words">
              {item.name} · {item.subject}
            </p>
            <p>
              {zh ? '资料版' : 'Version'} {item.version} · {zh ? '表格版' : 'Table'} {item.edition}{' '}
              · {item.disclosed ?? '—'}
            </p>
            <p>
              {zh ? '涉及期间' : 'Periods'} · {item.periods.join(' / ')}
            </p>
            <details>
              <summary>{zh ? '核对版本摘要' : 'Check edition digests'}</summary>
              <p className="break-all">
                {zh ? '原件' : 'Original'} · {item.original_digest}
              </p>
              <p className="break-all">
                {zh ? '表格' : 'Table'} · {item.table_digest}
              </p>
            </details>
          </li>
        ))}
      </ol>
      <div className="reference-actions">
        {page.offset > 0 && (
          <button
            className="secondary-button"
            onClick={() => setPage({ offset: page.offset - 20, scope: data.scope })}
          >
            {zh ? '上一组资料' : 'Previous versions'}
          </button>
        )}
        {last < data.total && (
          <button
            className="secondary-button"
            onClick={() => setPage({ offset: last, scope: data.scope })}
          >
            {zh ? '下一组资料' : 'Next versions'}
          </button>
        )}
      </div>
      {data.review && (
        <section>
          <strong>
            {data.review.accept
              ? zh
                ? '复核通过'
                : 'Accepted'
              : zh
                ? '需修订并重新试算'
                : 'Revise and run a new trial'}
          </strong>
          <p>
            {zh ? '复核号' : 'Review ID'} · <code>{data.review.operation}</code>
          </p>
          <ReviewResult value={data.review} zh={zh} />
        </section>
      )}
      {data.clearance !== 'eligible' && <p>{warnings[data.clearance][zh ? 0 : 1]}</p>}
      {last === data.total &&
        ((data.can_review && !data.review) || (data.can_publish && data.review?.accept)) &&
        data.clearance === 'eligible' && (
          <Decision
            key={data.scope + (data.review?.operation ?? '')}
            data={data}
            zh={zh}
            work={work}
          />
        )}
    </section>
  )
}

export function MappingReview(props: Props) {
  const [open, setOpen] = useState(false)
  const { zh } = props
  return (
    <div className="space-y-3">
      <button
        type="button"
        className="secondary-button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open
          ? zh
            ? '收起影响清单'
            : 'Hide affected versions'
          : zh
            ? '核对影响清单'
            : 'Check affected versions'}
      </button>
      {open && <Affected {...props} />}
    </div>
  )
}
