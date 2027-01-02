'use client'

import { useState } from 'react'
import { Operation, problems } from '@/components/admin/operation'
import type { Assignment, Change, Decision, Preview } from '@/contracts/verification'
import { denied } from '@/lib/api/use-decision'
import { useAssignments, useVerification, type Staff } from '../api/verification'
import { Conditions, Draft, readRule } from './verification-rule'

const messages = {
  ...problems,
  closed: [
    '当前岗位、分派或独立复核条件不符。请回资料管理核对。',
    'Review your assignment and independence in Materials.',
  ],
  invalid: [
    '核对条件、时限、证据和来源组。未保存。',
    'Check the limits, evidence and source groups. Nothing was saved.',
  ],
  conflict: [
    '修订或影响范围已变化，请重新核对。',
    'The revision or scope changed. Review it again.',
  ],
}
const actions = {
  save: ['保存草稿', 'Save draft'],
  publish: ['复核发布', 'Approve and publish'],
  retire: ['停用要求', 'Retire rule'],
}

function RecordView({ value, zh }: { value: Decision; zh: boolean }): React.JSX.Element {
  return (
    <div className="mt-2 space-y-1">
      <p>
        {actions[value.action][zh ? 0 : 1]} · {zh ? '修订' : 'Revision'} {value.revision} ·{' '}
        <time>{value.decided_at}</time>
      </p>
      <p>
        {zh ? '操作号' : 'Operation ID'} · <code>{value.operation}</code>
      </p>
      <p>
        {zh ? '提交时的修订' : 'Revision at submission'} · {value.revision - 1}
      </p>
      <p>
        {zh ? '草稿号' : 'Draft ID'} · <code>{value.proposal}</code>
      </p>
      <p>{value.reason}</p>
      <Conditions rule={value.requirements} zh={zh} />
    </div>
  )
}

function Edit({
  zh,
  view,
  send,
}: {
  zh: boolean
  view: Preview
  send: (request: Change) => void
}): React.JSX.Element {
  const [action, setAction] = useState<Change['action']>()
  const [invalid, setInvalid] = useState(false)
  const draft = view.last?.action === 'save' ? view.last : null
  const choices: Change['action'][] = []
  if (view.can_edit) choices.push('save')
  if (view.can_publish && draft && !view.contributed) choices.push('publish')
  if (view.can_publish && view.active) choices.push('retire')
  return (
    <>
      {draft && view.contributed && (
        <p>{zh ? '参与拟稿人员须交由他人独立复核。' : 'Contributors cannot approve this draft.'}</p>
      )}
      <div className="reference-actions">
        {choices.map((k) => (
          <button
            type="button"
            key={k}
            className="secondary-button"
            aria-pressed={action === k}
            onClick={() => {
              setAction(k)
              setInvalid(false)
            }}
          >
            {k === 'save' ? (zh ? '拟订要求' : 'Edit requirements') : actions[k][zh ? 0 : 1]}
          </button>
        ))}
      </div>
      {action && choices.includes(action) && (
        <form
          key={action}
          className="space-y-4 rounded-lg border p-4"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const base = {
              expected: view.revision,
              impact: view.impact.digest,
              reason: String(data.get('reason') ?? '').trim(),
            }
            if (!base.reason) {
              setInvalid(true)
              return
            }
            if (action === 'save') {
              const rule = readRule(data)
              if (!rule.success) {
                setInvalid(true)
                return
              }
              send({ ...base, action, requirements: rule.data })
            } else send({ ...base, action })
          }}
        >
          {action === 'save' && <Draft zh={zh} initial={(draft ?? view.active)?.requirements} />}
          {action === 'retire' && (
            <p>
              {zh
                ? '停用后新的时效判定将待核，历史依据保留。'
                : 'New checks will be unverified. Prior decisions keep their evidence.'}
            </p>
          )}
          <label className="schema-field">
            {zh ? '办理理由' : 'Reason'}
            <textarea name="reason" required maxLength={500} />
          </label>
          <label className="block">
            <input type="checkbox" required />{' '}
            {zh ? '已核对本次修订和影响范围' : 'I reviewed this revision and the affected scope'}
          </label>
          {invalid && <p role="alert">{messages.invalid[zh ? 0 : 1]}</p>}
          <button type="submit" className="primary-button">
            {zh ? '确认' : 'Confirm '}
            {actions[action][zh ? 0 : 1]}
          </button>
        </form>
      )}
    </>
  )
}

function Review({ staff, item }: { staff: Staff; item: Assignment }): React.JSX.Element {
  const { zh } = staff
  const { query, work } = useVerification(staff, item)
  const view = query.data
  if (denied(query.error) || work.issue === 'closed')
    return <p role="alert">{messages.closed[zh ? 0 : 1]}</p>
  return (
    <div className="space-y-4">
      <Operation work={work} zh={zh} messages={messages} revision />
      {work.saved && (
        <section role="status" className="rounded-lg border p-3">
          <h3>{zh ? '本人回执' : 'My receipt'}</h3>
          <RecordView value={work.saved} zh={zh} />
        </section>
      )}
      {query.isError ? (
        <button type="button" className="secondary-button" onClick={() => void query.refetch()}>
          {zh ? '重新读取核验要求' : 'Reload requirements'}
        </button>
      ) : view ? (
        <section className="space-y-4">
          <p>
            {zh ? '当前修订' : 'Revision'} {view.revision} · {zh ? '涉及资料' : 'Materials'}{' '}
            {view.impact.materials} · {zh ? '在用方法' : 'Active methods'} {view.impact.methods} ·{' '}
            {zh ? '未办请求' : 'Pending requests'} {view.impact.pending}
          </p>
          <p className="text-muted-foreground">
            {zh
              ? '按本库资料、当前有效的方法取用授权和最新需求修订预览。发布不改方法原稿，也不发起购买。'
              : 'Counts cover local materials, active method grants and the latest request revisions. Publication leaves methods unchanged and initiates no purchases.'}
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="min-w-0 rounded-lg border p-3">
              <h3 className="font-semibold">{zh ? '现行要求' : 'In force'}</h3>
              {view.active ? (
                <RecordView value={view.active} zh={zh} />
              ) : (
                <p>{zh ? '无现行要求，时效待核。' : 'No active rule. Freshness is unverified.'}</p>
              )}
            </section>
            {view.last && view.last.action !== 'publish' && (
              <section className="min-w-0 rounded-lg border p-3">
                <h3 className="font-semibold">
                  {view.last.action === 'save'
                    ? zh
                      ? '待复核草稿'
                      : 'Proposed rule'
                    : zh
                      ? '停用记录'
                      : 'Retired'}
                </h3>
                <RecordView value={view.last} zh={zh} />
              </section>
            )}
          </div>
          {!work.busy && !work.outstanding && (
            <Edit
              key={view.revision + ':' + view.impact.digest}
              zh={zh}
              view={view}
              send={work.send}
            />
          )}
        </section>
      ) : (
        <p role="status">{zh ? '正在核对要求…' : 'Checking requirements…'}</p>
      )}
    </div>
  )
}

export function Verification({ staff }: { staff: Staff }): React.JSX.Element {
  const { zh, actor } = staff
  const query = useAssignments(actor)
  const [selected, setSelected] = useState('')
  const id = (v: Assignment): string => v.doc_type + '.' + v.purpose
  if (denied(query.error)) return <p role="alert">{messages.closed[zh ? 0 : 1]}</p>
  if (query.error)
    return (
      <button type="button" className="secondary-button" onClick={() => void query.refetch()}>
        {zh ? '重新读取分派' : 'Reload assignments'}
      </button>
    )
  if (!query.data) return <p role="status">{zh ? '读取分派…' : 'Checking assignments…'}</p>
  const list = query.data
  const item = selected ? list.find((v) => id(v) === selected) : list[0]
  return (
    <div className="space-y-4 text-sm wrap-anywhere">
      <h2 className="text-lg font-semibold">
        {zh ? '版本与出处 · 核验要求' : 'Versions and sources · Verification requirements'}
      </h2>
      {!item ? (
        <p>{zh ? '暂无对应的核验要求分派。' : 'No matching assignment.'}</p>
      ) : (
        <>
          <label className="schema-field">
            {zh ? '知识类型和用途' : 'Type and purpose'}
            <select value={id(item)} onChange={(e) => setSelected(e.target.value)}>
              {list.map((v) => (
                <option key={id(v)} value={id(v)}>
                  {zh ? v.label : v.doc_type} ·{' '}
                  {v.purpose === 'delegation'
                    ? zh
                      ? '工作台执行'
                      : 'Workbench run'
                    : zh
                      ? '工坊试跑'
                      : 'Lab trial'}
                </option>
              ))}
            </select>
          </label>
          <Review key={id(item)} staff={staff} item={item} />
        </>
      )}
    </div>
  )
}
