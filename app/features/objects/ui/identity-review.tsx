import { useState, type FormEvent } from 'react'
import { endings, precision } from '@/contracts/object-view'
import {
  proposal,
  verdict,
  type Case,
  type Instruction,
  type Term,
} from '@/contracts/object-identities'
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
const ends = {
  known: ['已知结束时间', 'Known end'],
  ongoing: ['明确持续有效', 'Explicitly ongoing'],
  unknown: ['结束时间未知', 'End unknown'],
}
const units = {
  year: ['年', 'Year'],
  month: ['月', 'Month'],
  day: ['日', 'Day'],
  instant: ['时刻', 'Instant'],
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
function Period({ zh, v }: { zh: boolean; v: Term }): React.JSX.Element {
  const n = zh ? 0 : 1
  return (
    <p>
      {v.label} · {units[v.precision][n]} · {v.since} — {v.until ?? ends[v.ending][n]}{' '}
      {v.until && (zh ? '（不含）' : '(exclusive)')}
    </p>
  )
}
function Claim({ v, zh }: { v: Case; zh: boolean }): React.JSX.Element {
  return (
    <>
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
      <label className="schema-field">
        {zh ? '证据所载名称' : 'Name in evidence'}
        <input name="label" maxLength={200} required />
      </label>
      <PeriodFields zh={zh} zone={v.zone} />
    </>
  )
}

export function periodInput(data: FormData): {
  precision: FormDataEntryValue | null
  ending: FormDataEntryValue | null
  since: string
  until: string | null
} {
  return {
    precision: data.get('precision'),
    ending: data.get('ending'),
    since: String(data.get('since')).trim(),
    until: String(data.get('until') ?? '').trim() || null,
  }
}

export function PeriodFields({ zh, zone }: { zh: boolean; zone: string }): React.JSX.Element {
  const n = zh ? 0 : 1
  const [end, change] = useState<Term['ending']>('unknown')
  return (
    <>
      <p className="text-sm">
        {zh
          ? '按原文精度填写。年、月、日从当地期初零时起算，结束时点不包含在内。'
          : 'Use the source precision. Calendar terms start at local midnight and exclude the end.'}{' '}
        {zone}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="schema-field">
          {zh ? '时间精度' : 'Precision'}
          <select name="precision" defaultValue="day">
            {precision.options.map((u) => (
              <option value={u} key={u}>
                {units[u][n]}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field">
          {zh ? '结束条件' : 'End condition'}
          <select name="ending" value={end} onChange={(e) => change(endings.parse(e.target.value))}>
            {endings.options.map((u) => (
              <option value={u} key={u}>
                {ends[u][n]}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field">
          {zh ? '开始时间（含时区）' : 'Start with offset'}
          <input name="since" required placeholder="2026-01-01T00:00:00+08:00" />
        </label>
        {end === 'known' && (
          <label className="schema-field">
            {zh ? '结束时间（含时区）' : 'End with offset'}
            <input name="until" required placeholder="2027-01-01T00:00:00+08:00" />
          </label>
        )}
      </div>
    </>
  )
}

type Deciding = { zh: boolean; grant: Mandate; value: Case; send: (input: Instruction) => void }
type Action = Exclude<Instruction['action'], 'scan'>
function permitted(v: Case, g: Mandate): Action[] {
  if (v.status === 'submitted' && v.active && g.can_review && !v.own) return [...verdict.options]
  const actions: Action[] = []
  if (v.active && g.can_edit && ['pending', 'linked', 'returned'].includes(v.status))
    actions.push('submit')
  if (g.can_publish && ['approved', 'linked'].includes(v.status)) actions.push('withdraw')
  return actions
}
function Decide({ zh, grant, value: v, send }: Deciding): React.JSX.Element {
  const [draft, set] = useState<{ action: Action; digest: string }>()
  const [invalid, error] = useState(false)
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
              set({ action: a, digest: v.digest })
            }}
          >
            {actions[a][n]}
          </button>
        ))}
      </div>
    )
  const { action } = draft
  const stale = draft.digest !== v.digest
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (stale || !allowed.includes(action)) return
    const data = new FormData(event.currentTarget)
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
      <fieldset className="min-w-0 space-y-3" disabled={stale}>
        {action === 'submit' && <Claim zh={zh} v={v} />}
        <DecisionFields zh={zh} />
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
            {zh ? '确认' : 'Confirm '}
            {actions[action][n]}
          </button>
        )}
        {stale && allowed.includes(action) && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => set({ action, digest: v.digest })}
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
      {v.history.length > 0 && (
        <section className="space-y-2">
          <h4 className="font-semibold">{zh ? '办理记录' : 'Decision history'}</h4>
          {v.history.map((r) => (
            <article className="space-y-1 border-l-2 pl-3" key={r.operation}>
              <p>
                {actions[r.action][n]} · {zh ? '修订' : 'Revision'} {r.revision} · {r.recorded}
              </p>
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
