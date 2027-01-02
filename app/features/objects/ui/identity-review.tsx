import { useState, type FormEvent } from 'react'
import { statusLabels } from '@/components/common/object-view'
import { PeriodText } from '@/components/common/object-evidence'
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
function Impact({ zh, v }: { zh: boolean; v: Case }): React.JSX.Element | null {
  const data = v.impact
  if (!data) return null
  const pending = v.status === 'submitted' ? v.history[0] : undefined
  return (
    <section className="min-w-0 space-y-2 rounded-lg border p-3 break-all">
      <h4 className="font-semibold">{zh ? '当前认定和更正影响' : 'Current approval and impact'}</h4>
      <p>
        {zh
          ? '本次只更正这份依据记载的名称和期间。对象编号不变，原裁定与历史引用保留。'
          : 'Correct only this source’s name and term. The identity, earlier decisions and historical references are retained.'}
      </p>
      <Period zh={zh} v={data.current} />
      <p>
        {zh ? '原认定号' : 'Original approval'} · <code>{data.current.operation}</code>
      </p>
      {pending?.claim && (
        <>
          <h5 className="font-semibold">{zh ? '待复核更正' : 'Proposed correction'}</h5>
          <Period zh={zh} v={pending.claim} />
          {pending.impact !== data.digest && (
            <p role="alert">
              {zh
                ? '提交后影响已变化。请退回重核，不能沿用原预览。'
                : 'The impact changed after submission. Return for another comparison before approval.'}
            </p>
          )}
        </>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '其他名称与标识' : 'Other names and identifiers'} {data.names.length}
        </summary>
        {data.names.map((a) => (
          <div key={a.operation} className="border-t py-2">
            <Period zh={zh} v={a} />
            <p>
              {a.namespace} · {a.identifier} · {a.edition}
            </p>
          </div>
        ))}
      </details>
      <details open>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '关联关系及属性' : 'Relationships and attributes'} {data.links.length}
        </summary>
        {data.links.map((l) => (
          <div key={l.assertion} className="border-t py-2">
            <p>
              {l.caption} · {statusLabels[l.state][zh ? 0 : 1]} · {zh ? '修订' : 'Revision'}{' '}
              {l.revision} · {l.assertion}
            </p>
            <p>
              {l.subject} {l.target && '→ ' + l.target}
            </p>
            <PeriodText value={l} zh={zh} />
            <p>
              {zh ? '依据' : 'Evidence'} {l.basis} · {zh ? '待核' : 'Pending'} {l.pending}
            </p>
          </div>
        ))}
      </details>
      <details>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '引用原认定的公开记录' : 'Public records referencing this approval'}{' '}
          {data.references.length}
        </summary>
        {data.references.map((r) => (
          <p key={r}>{r}</p>
        ))}
      </details>
    </section>
  )
}

function Claim({ v, zh }: { v: Case; zh: boolean }): React.JSX.Element {
  return (
    <>
      {!v.impact && (
        <label className="schema-field">
          {zh ? '拟关联对象' : 'Target'}
          <select name="basis" required defaultValue="">
            <option value="" disabled>
              {zh ? '请比对时段后选择' : 'Compare terms first'}
            </option>
            <option value="new">{zh ? '新建独立对象' : 'New, distinct object'}</option>
            {v.references.map((ref) => (
              <option key={ref.operation} value={ref.operation}>
                {ref.label} · {ref.identity} · {ref.since}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="schema-field">
        {zh ? '证据所载名称' : 'Name in evidence'}
        <input name="label" maxLength={200} required defaultValue={v.impact?.current.label} />
      </label>
      <PeriodFields zh={zh} zone={v.zone} initial={v.impact?.current} />
    </>
  )
}

type Deciding = { zh: boolean; grant: Mandate; value: Case; send: (input: Instruction) => void }
type Action = Exclude<Instruction['action'], 'scan'>
function permitted(v: Case, g: Mandate): Action[] {
  const actions: Action[] = []
  if (v.status === 'submitted' && v.active && g.can_review && !v.own)
    actions.push(
      ...verdict.options.filter(
        (a) => a !== 'approve' || v.impact?.digest === v.history[0]?.impact,
      ),
    )
  if (
    v.active &&
    g.can_edit &&
    v.status !== 'submitted' &&
    (v.impact || ['pending', 'linked', 'returned'].includes(v.status))
  )
    actions.push('submit')
  if (g.can_publish && (v.impact || v.status === 'linked')) actions.push('withdraw')
  return actions
}
function Decide({ zh, grant, value: v, send }: Deciding): React.JSX.Element {
  const [draft, set] = useState<{ action: Action; digest: string }>()
  const [invalid, error] = useState(false)
  const [preview, review] = useState<Extract<Instruction, { action: 'submit' }>['claim']>()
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
  const changing = action === 'submit' && v.impact
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (stale || !allowed.includes(action)) return
    const data = new FormData(event.currentTarget)
    if (changing && !preview) {
      const next = proposal.safeParse({
        label: data.get('label'),
        ...periodInput(data),
        basis: changing.current.operation,
      })
      error(!next.success)
      if (next.success) review(next.data)
      return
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
      if (changing && preview) {
        send({ ...base, action, claim: preview, impact: changing.digest })
        return
      }
      const value = proposal.safeParse({
        label: data.get('label'),
        ...periodInput(data),
        basis: data.get('basis') === 'new' ? null : data.get('basis'),
      })
      error(!value.success)
      if (value.success) send({ ...base, action, claim: value.data })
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
            <Claim zh={zh} v={v} />
          </fieldset>
        )}
        {changing && preview && (
          <>
            <h4 className="font-semibold">{zh ? '更正前后' : 'Before and after'}</h4>
            <Period zh={zh} v={changing.current} />
            <Period zh={zh} v={preview} />
            <button type="button" className="secondary-button" onClick={() => review(undefined)}>
              {zh ? '返回修改' : 'Edit correction'}
            </button>
          </>
        )}
        {(!changing || preview) && <DecisionFields zh={zh} />}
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
        {!stale && (
          <button type="submit" className="primary-button">
            {changing && !preview
              ? zh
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
  const { value: v, zh } = props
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
                  {zh ? '更正原认定' : 'Corrects approval'} · {r.claim.basis}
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
