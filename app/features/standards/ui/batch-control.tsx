import { useState } from 'react'
import { rollback, type Progress, type Control } from '@/contracts/standards'
import { denied, useStandard, type Work } from '../api/standards'

const actions = {
  pause: ['暂停未派项', 'Pause unsent items'],
  resume: ['恢复未派项', 'Resume unsent items'],
  retry: ['重试这一项', 'Retry this item'],
  rollback: ['回退此规则', 'Withdraw this rule'],
}
const outcome = {
  restore: ['恢复', 'Restore'],
  waiting: ['待处理', 'Pending review'],
  keep: ['保留后续结果', 'Keep later result'],
}
type Selection = { action: Control['action']; failure?: string; scope?: string }
type Props = { data: Progress; work: Work; zh: boolean }

function Totals({
  data,
  zh,
}: {
  data: Pick<Control, 'restore' | 'waiting' | 'keep'>
  zh: boolean
}) {
  return (
    <p>
      {(Object.keys(outcome) as (keyof typeof outcome)[])
        .map((k) => outcome[k][zh ? 0 : 1] + ' ' + data[k])
        .join(' · ')}
    </p>
  )
}

export function ControlResult({ saved, zh }: { saved: Control; zh: boolean }) {
  return (
    <section className="reference-notice space-y-2">
      <p role="status">
        {zh ? '已办理' : 'Recorded'} · {actions[saved.action][zh ? 0 : 1]}
      </p>
      <code>{saved.operation}</code>
      <p>{saved.reason}</p>
      {saved.failure && (
        <p>
          {zh ? '原失败尝试' : 'Previous failure'} · {saved.failure}
        </p>
      )}
      {saved.revision && (
        <>
          <p>
            {zh ? '生效规则版' : 'Active revision'} · {saved.revision}
          </p>
          <Totals data={saved} zh={zh} />
        </>
      )}
    </section>
  )
}

function Confirm({
  data,
  work,
  zh,
  action,
  failure,
  scope,
  close,
}: Props & Selection & { close: () => void }) {
  const [checked, setChecked] = useState(false)
  const [reason, setReason] = useState('')
  const locked = !!work.outstanding || work.busy || !checked || !reason.trim()
  return (
    <form
      className="space-y-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (locked) return
        void work.send({
          kind: 'control',
          data: {
            publication: data.publication,
            expected: data.last,
            reason: reason.trim(),
            action,
            failure: failure ?? null,
            scope: scope ?? null,
          },
        })
      }}
    >
      <h3 className="font-semibold">{actions[action][zh ? 0 : 1]}</h3>
      <p>
        {zh ? '发布号' : 'Publication'} · {data.publication}
      </p>
      {failure && (
        <p>
          {zh ? '原失败尝试' : 'Previous failure'} · {failure}
        </p>
      )}
      {action !== 'retry' && (
        <p>
          {zh ? '未派' : 'Unsent'} {data.pending} ·{' '}
          {zh ? '在途项只按原号查证' : 'In progress, check the original attempt only'} {data.sent}
        </p>
      )}
      {action === 'rollback' && (
        <p>
          {zh
            ? '新查询停用该规则，旧报告保留当时的引用。'
            : 'New queries will no longer use this rule. Existing reports keep their references.'}
        </p>
      )}
      <label className="schema-field">
        {zh ? '办理依据' : 'Reason'}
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
        {zh
          ? '已核对发布号和本次办理范围'
          : 'I checked the publication and the scope of this action'}
      </label>
      <div className="reference-actions">
        <button type="submit" disabled={locked} className="primary-button">
          {zh ? '确认办理' : 'Confirm'}
        </button>
        <button type="button" disabled={work.busy} className="secondary-button" onClick={close}>
          {zh ? '取消' : 'Cancel'}
        </button>
      </div>
    </form>
  )
}

function Withdrawal({ data, work, zh, close }: Props & { close: () => void }) {
  const [page, setPage] = useState({ offset: 0, scope: '' })
  const result = useStandard(
    work.actor,
    'releases/' + data.publication + '/rollback?offset=' + page.offset,
    rollback,
  )
  const check = result.data
  if (denied(result.error))
    return (
      <p role="alert">
        {zh ? '当前无回退权限，请重新核对岗位。' : 'Check your role before proceeding.'}
      </p>
    )
  if (
    result.error ||
    (check &&
      (check.publication !== data.publication ||
        check.last !== data.last ||
        check.sent !== data.sent ||
        check.pending !== data.pending ||
        (page.scope && page.scope !== check.scope)))
  ) {
    return (
      <p role="alert">
        {zh ? '范围变化或暂不可用，请重查进度。' : 'Scope changed or unavailable. Reload progress.'}
      </p>
    )
  }
  if (!check || result.isFetching)
    return <p role="status">{zh ? '正在核对可恢复结果…' : 'Checking previous results…'}</p>
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{zh ? '核对回退范围' : 'Check withdrawal scope'}</h3>
      <p>
        {zh ? '现行规则' : 'Active revision'} · {check.base}
      </p>
      <Totals data={check} zh={zh} />
      <p>
        {zh
          ? '没有仍合用的旧结果时转待处理。已停用资料不会恢复。'
          : 'Where no earlier result is safe, the item remains pending. Disabled sources stay unavailable.'}
      </p>
      <ol className="space-y-2">
        {check.items.map((t, i) => (
          <li key={String(t.material) + i} className="border-t pt-2">
            {t.name
              ? t.name + ' · v' + t.version + ' · ' + (zh ? '表格版' : 'Table') + ' ' + t.edition
              : zh
                ? '来源已不可查'
                : 'Source unavailable'}{' '}
            · {outcome[t.outcome][zh ? 0 : 1]} {t.replacement ?? ''}
          </li>
        ))}
      </ol>
      {page.offset > 0 && (
        <button
          className="secondary-button"
          onClick={() => setPage({ offset: page.offset - 20, scope: check.scope })}
        >
          {zh ? '上一组资料' : 'Previous versions'}
        </button>
      )}
      {check.more ? (
        <button
          className="secondary-button"
          onClick={() => setPage({ offset: page.offset + 20, scope: check.scope })}
        >
          {zh ? '下一组资料' : 'Next versions'}
        </button>
      ) : (
        <Confirm
          key={check.scope}
          action="rollback"
          scope={check.scope}
          close={close}
          data={data}
          work={work}
          zh={zh}
        />
      )}
    </section>
  )
}

export function BatchControl({ data, work, zh, failure }: Props & { failure?: string }) {
  const [selection, select] = useState<Selection>()
  const close = () => select(undefined)
  if (!data.can_control || data.reversed_by || work.outstanding) return null
  if (selection?.action === 'rollback')
    return <Withdrawal data={data} work={work} zh={zh} close={close} />
  if (selection && (data.available || selection.action === 'pause'))
    return <Confirm {...selection} data={data} work={work} zh={zh} close={close} />
  const action = data.paused ? 'resume' : 'pause'
  if (failure)
    return (
      <button
        type="button"
        disabled={work.busy}
        onClick={() => select({ action: 'retry', failure })}
        className="secondary-button"
      >
        {actions.retry[zh ? 0 : 1]}
      </button>
    )
  return (
    <div className="reference-actions">
      {data.pending > 0 && (data.available || !data.paused) && (
        <button
          type="button"
          disabled={work.busy}
          onClick={() => select({ action })}
          className="secondary-button"
        >
          {actions[action][zh ? 0 : 1]}
        </button>
      )}
      <button
        type="button"
        disabled={work.busy}
        onClick={() => select({ action: 'rollback' })}
        className="secondary-button"
      >
        {zh ? '核对回退范围' : 'Check withdrawal scope'}
      </button>
    </div>
  )
}
