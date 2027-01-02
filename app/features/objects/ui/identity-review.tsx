import { useState, type FormEvent } from 'react'
import { GraphFailure } from '@/components/common/object-view'
import { Impact } from './identity-impact'
import { Choose } from './object-choice'
import type { Desk } from '../api/assertions'
import { useComparison } from '../api/identities'
import { Period, PeriodFields, periodInput } from './identity-period'
import { proposal, verdict, type Case, type Instruction } from '@/contracts/object-identities'
import type { Mandate } from '@/contracts/object-rules'

export const states = {
  pending: ['待核对', 'Pending'],
  submitted: ['待复核', 'In review'],
  approved: ['已认定', 'Approved'],
  rejected: ['已排除', 'Rejected'],
  returned: ['待补正', 'Returned'],
  withdrawn: ['已撤证', 'Withdrawn'],
  linked: ['已自动关联', 'Matched'],
}
export const actions = {
  scan: ['核对既有版本', 'Review existing editions'],
  submit: ['提交复核', 'Submit for review'],
  approve: ['批准', 'Approve'],
  return: ['退回补正', 'Request corrections'],
  reject: ['排除', 'Reject'],
  withdraw: ['撤回本项依据', 'Withdraw this evidence'],
  link: ['按可靠标识关联', 'Link by verified identifier'],
}
const flag = (value: boolean, zh: boolean) =>
  value ? (zh ? '可靠标识' : 'Reliable identifier') : zh ? '须人工核对' : 'Manual review required'

export function DecisionFields({
  zh,
  scan = false,
}: {
  zh: boolean
  scan?: boolean
}): React.JSX.Element {
  return (
    <>
      <label className="schema-field">
        {zh ? '办理理由' : 'Reason'}
        <textarea name="reason" maxLength={500} required rows={2} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" required />
        {scan
          ? zh
            ? '已核对本批版本及来源'
            : 'I checked these editions and sources'
          : zh
            ? '已核对本项依据、有效期和影响'
            : 'I checked the evidence, term and impact'}
      </label>
    </>
  )
}
type Deciding = Desk & { value: Case; send: (input: Instruction) => void }
type Action = Exclude<Instruction['action'], 'scan'>
function permitted(v: Case, g: Mandate): Action[] {
  const actions: Action[] = []
  if (v.status === 'submitted' && v.active && g.can_review && !v.own)
    actions.push(
      ...verdict.options.filter(
        (a) =>
          a !== 'approve' ||
          (v.impact?.digest === v.history[0]?.impact &&
            (v.history[0]?.claim?.basis ?? undefined) === v.impact?.current.operation),
      ),
    )
  if (
    v.active &&
    g.can_edit &&
    v.status !== 'submitted' &&
    (v.impact || ['pending', 'linked', 'returned'].includes(v.status))
  )
    actions.push('submit')
  if (g.can_publish && (v.impact?.kind === 'correct' || v.status === 'linked'))
    actions.push('withdraw')
  return actions
}
function Decide({ staff, grant, value: v, send }: Deciding): React.JSX.Element {
  const { zh } = staff
  const [draft, set] = useState<{ action: Action; digest: string }>()
  const [invalid, error] = useState(false)
  const [existing, pick] = useState(false)
  const [preview, review] = useState<{
    claim: Extract<Instruction, { action: 'submit' }>['claim']
    identity: string
  }>()
  const selected = useComparison(
    { staff, grant },
    preview?.identity ? v.candidate : '',
    preview?.identity,
  )
  const n = zh ? 0 : 1
  const allowed = permitted(v, grant)
  if (!draft)
    return (
      <div className="flex flex-wrap gap-2">
        {allowed.map((a) => (
          <button
            className="secondary-button"
            key={a}
            onClick={() => {
              error(false)
              review(undefined)
              pick(false)
              set({ action: a, digest: v.digest })
            }}
          >
            {v.impact && a === 'submit'
              ? zh
                ? '更正名称或有效期'
                : 'Correct name or term'
              : actions[a][n]}
          </button>
        ))}
      </div>
    )
  const { action } = draft
  const stale = draft.digest !== v.digest || !allowed.includes(action)
  const attaching = action === 'submit' && existing
  const changing = action === 'submit' && (!!v.impact || attaching)
  const checked = attaching ? selected.data : v
  const blocked =
    attaching &&
    !!preview &&
    (selected.isFetching || selected.isError || !checked || checked.revision !== v.revision)
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (stale || blocked) return
    const data = new FormData(event.currentTarget)
    const value =
      action === 'submit' && !preview
        ? proposal.safeParse({
            label: data.get('label'),
            ...periodInput(data),
            basis: null,
          })
        : null
    if (value) {
      const identity = attaching ? String(data.get('identity') ?? '') : ''
      if (!value.success || (attaching && !identity)) {
        error(true)
        return
      }
      error(false)
      if (changing) {
        review({ claim: value.data, identity })
        return
      }
    }
    const reason = String(data.get('reason') ?? '').trim()
    if (!reason) {
      error(true)
      return
    }
    const base = {
      assignment: grant.assignment,
      candidate: v.candidate,
      expected: v.revision,
      digest: v.digest,
      reason,
    }
    if (action === 'submit') {
      if (changing) {
        if (preview && checked?.impact)
          send({
            ...base,
            action,
            claim: { ...preview.claim, basis: checked.impact.current.operation },
            impact: checked.impact.digest,
            digest: checked.digest,
          })
        return
      }
      if (value?.success && data.get('mode') === 'new') send({ ...base, action, claim: value.data })
    } else if (action === 'withdraw') send({ ...base, action })
    else if (v.history[0]) send({ ...base, action, proposal: v.history[0].operation })
  }
  return (
    <form className="space-y-3 rounded-lg border p-3" onSubmit={submit}>
      <h4 className="font-semibold">{actions[action][n]}</h4>
      {action === 'withdraw' && (
        <p>
          {zh
            ? '此项依据和仅依赖它的自动关联将失效。其他独立认定继续按原依据核对。'
            : 'This evidence and links relying solely on it will stop. Independent claims retain their own evidence.'}
        </p>
      )}
      <fieldset key={draft.digest} className="min-w-0 space-y-3" disabled={stale}>
        {action === 'submit' && (
          <fieldset className="min-w-0 space-y-2" disabled={!!preview}>
            {!v.impact && (
              <label className="schema-field">
                {zh ? '拟关联对象' : 'Target'}
                <select
                  name="mode"
                  required
                  defaultValue=""
                  onChange={(e) => pick(e.target.value === 'existing')}
                >
                  <option value="" disabled>
                    {zh ? '请比对时段后选择' : 'Compare terms first'}
                  </option>
                  <option value="new">{zh ? '新建独立对象' : 'New, distinct object'}</option>
                  <option value="existing">{zh ? '沿用已有对象' : 'Use an existing object'}</option>
                </select>
              </label>
            )}
            {attaching && <Choose desk={{ staff, grant }} name="identity" type={v.entity} />}
            <label className="schema-field">
              {zh ? '证据所载名称' : 'Name in evidence'}
              <input name="label" maxLength={200} required defaultValue={v.impact?.current.label} />
            </label>
            <PeriodFields zh={zh} zone={v.zone} initial={v.impact?.current} />
          </fieldset>
        )}
        {changing && preview && (
          <>
            {attaching &&
              (selected.isError ? (
                <GraphFailure zh={zh} reload={() => void selected.refetch()} />
              ) : !checked || selected.isFetching ? (
                <p role="status">{zh ? '正在核对来源…' : 'Checking sources…'}</p>
              ) : checked.revision !== v.revision ? (
                <p role="alert">
                  {zh ? '候选已更新，请重新打开核对。' : 'The candidate changed. Reopen to review.'}
                </p>
              ) : (
                <Impact v={checked} zh={zh} />
              ))}
            {!blocked && checked?.impact && (
              <>
                <h4 className="font-semibold">
                  {attaching
                    ? zh
                      ? '新证据所载名称和期间'
                      : 'New name and term'
                    : zh
                      ? '更正前后'
                      : 'Before and after'}
                </h4>
                {!attaching && <Period zh={zh} v={checked.impact.current} />}
                <Period zh={zh} v={preview.claim} />
              </>
            )}
            <button type="button" className="secondary-button" onClick={() => review(undefined)}>
              {zh ? '返回修改' : 'Edit proposal'}
            </button>
          </>
        )}
        {!blocked && (!changing || preview) && <DecisionFields key={checked?.digest} zh={zh} />}
      </fieldset>
      {invalid && (
        <p role="alert">
          {zh
            ? '请填写名称、理由和带时区的有效时段。'
            : 'Enter a name, a reason and a valid interval with offsets.'}
        </p>
      )}
      {stale && (
        <p role="status">
          {zh
            ? '依据或修订已更新，请核对上方最新记录。'
            : 'The evidence or revision changed. Review the latest record above.'}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!stale && !blocked && (
          <button type="submit" className="primary-button">
            {changing && !preview
              ? attaching
                ? zh
                  ? '预览关联'
                  : 'Preview link'
                : zh
                  ? '预览更正'
                  : 'Preview correction'
              : (zh ? '确认' : 'Confirm ') + actions[action][n]}
          </button>
        )}
        {stale && allowed.includes(action) && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              review(undefined)
              pick(false)
              set({ action, digest: v.digest })
            }}
          >
            {zh ? '已比对最新修订' : 'I compared the latest revision'}
          </button>
        )}
        <button type="button" className="secondary-button" onClick={() => set(undefined)}>
          {zh ? '收起办理栏' : 'Close decision'}
        </button>
      </div>
    </form>
  )
}

export function IdentityComparison(props: Deciding): React.JSX.Element {
  const {
    value: v,
    staff: { zh },
  } = props
  const n = zh ? 0 : 1
  const pin = v.source
  return (
    <>
      <h3 className="text-lg font-semibold">
        {v.identifier} · {states[v.status][n]} · {zh ? '修订' : 'Revision'} {v.revision}
      </h3>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="min-w-0 space-y-2 rounded-lg border p-3">
          <h4 className="font-semibold">{zh ? '来源与时段' : 'Source and date'}</h4>
          <p>
            {v.entity} · {v.namespace} · {flag(v.reliable, zh)}
          </p>
          <p>
            {pin.channel} · {pin.kind} · {pin.publication} · {zh ? '原修订' : 'Original revision'}{' '}
            {pin.original}
          </p>
          <p>
            {zh ? '出处' : 'Evidence'} {pin.evidence} · {pin.field} = {v.identifier}
          </p>
          <p>
            {zh ? '披露时点' : 'Disclosure time'} {pin.start ?? (zh ? '待核' : 'Unknown')}{' '}
            {pin.end && (
              <>
                — {pin.end} {zh ? '（不含）' : '(exclusive)'}
              </>
            )}
          </p>
          <p>
            {zh ? '资料' : 'Material'} {pin.material} · {zh ? '版本' : 'Version'} {v.version}
          </p>
          <p className="text-sm">
            {zh ? '版本标识' : 'Edition ID'} {v.edition}
          </p>
          <p className="text-sm">
            {zh ? '规则' : 'Rule'} {v.rule} · {v.zone}
          </p>
          {!v.active && <p>{zh ? '本规则已停止新采用。' : 'No new decisions under this rule.'}</p>}
        </section>
        <section className="min-w-0 space-y-2 rounded-lg border p-3">
          <h4 className="font-semibold">{zh ? '同一标识的认定' : 'Claims for this identifier'}</h4>
          {v.conflict ? (
            <p role="alert">
              {zh
                ? '时段不明或标识有冲突，保留待核。'
                : 'Ambiguous term or conflicting identifiers. Review required.'}
            </p>
          ) : v.matched ? (
            <p>
              {zh ? '披露时段内唯一命中' : 'Unique match at disclosure'} · <code>{v.matched}</code>
            </p>
          ) : (
            <p>
              {zh
                ? '未唯一命中，不能按名称自动合并。'
                : 'No unique match. Names cannot establish identity.'}
            </p>
          )}
          {v.references.map((r) => (
            <div key={r.operation} className="space-y-1 border-t pt-2">
              <Period v={r} zh={zh} />
              <p>
                {zh ? '对象标识' : 'Object ID'} <code>{r.identity}</code>
              </p>
              <p className="text-sm">
                {zh ? '依据版本' : 'Evidence edition'} {r.edition}
              </p>
            </div>
          ))}
        </section>
      </div>
      <Impact v={v} zh={zh} />
      {v.history.length > 0 && (
        <section className="space-y-2">
          <h4 className="font-semibold">{zh ? '办理记录' : 'Decision history'}</h4>
          {v.history.map((r) => (
            <article className="space-y-1 border-l-2 pl-3" key={r.operation}>
              <p>
                {actions[r.action][n]} · {zh ? '修订' : 'Revision'} {r.revision} · {r.recorded}
              </p>
              {r.impact && r.claim?.basis && (
                <p>
                  {zh ? '所据认定' : 'Based on approval'} · {r.claim.basis}
                </p>
              )}
              {r.claim && (
                <>
                  <Period zh={zh} v={r.claim} />
                  <p>{r.identity ?? (zh ? '新建独立对象' : 'New, distinct object')}</p>
                </>
              )}
              {r.action !== 'link' && <p>{r.reason}</p>}
              <p className="text-sm">
                {zh ? '操作号' : 'Operation'} <code>{r.operation}</code>
              </p>
            </article>
          ))}
        </section>
      )}
      {v.own && v.status === 'submitted' && (
        <p>{zh ? '须由另一名获准人员复核。' : 'An independent reviewer is required.'}</p>
      )}
      <Decide {...props} />
    </>
  )
}
