import { type FormEvent, useState } from 'react'
import { Operation, problems } from '@/components/admin/operation'
import {
  definition,
  type Change,
  type Desk,
  type Receipt,
  type Impact,
  type Command,
  type Mandate,
  type Rule,
} from '@/contracts/object-rules'
import { ApiClientError } from '@/lib/api/client'
import { denied, type DecisionWork } from '@/lib/api/use-decision'
import { useRules, preview, type Staff } from '../api/rules'
import { RuleEditor, initial } from './editor'

const messages = {
  ...problems,
  invalid: [
    '请核对代码、字段、有效期、标识和关系两端。',
    'Check the codes, fields, dates, identifiers and endpoints.',
  ],
  conflict: ['依据或修订有变，请重新核对。', 'Evidence or revision changed. Please review again.'],
}
const actions = {
  save: ['保存草稿', 'Save draft'],
  publish: ['复核发布', 'Approve and publish'],
  retire: ['停用规则', 'Retire rules'],
}
function Effects({ zh, value: v }: { zh: boolean; value: Impact }): React.JSX.Element {
  return (
    <p className="break-words">
      {zh ? '获准公开版本' : 'Approved public versions'} {v.versions} ·{' '}
      {zh ? '可核可靠标识' : 'Reliable ID present'} {v.identified} ·{' '}
      {zh ? '时间待核' : 'Uncertain dates'} {v.undated} · {zh ? '标识冲突' : 'Conflicting IDs'}{' '}
      {v.conflicting} · {zh ? '影响版本' : 'Affected versions'} {v.affected}
    </p>
  )
}

function Detail({ zh, data }: { zh: boolean; data: Rule }): React.JSX.Element {
  return (
    <ul className="grid min-w-0 gap-1 break-words">
      <li>
        {data.since} – {data.until ?? (zh ? '持续有效' : 'Open-ended')} · {data.zone}
      </li>
      {data.entities.map((e) => (
        <li key={'e' + e.code}>
          {e.name} · {e.code} {e.meaning}
        </li>
      ))}
      {data.identifiers.map((id, i) => (
        <li key={'i' + i}>
          {id.channel} · {id.kind} · {id.field} → {id.namespace} · {id.entity} ·{' '}
          {id.reliable ? (zh ? '可靠标识' : 'Reliable ID') : zh ? '待核线索' : 'Hint only'}
        </li>
      ))}
      {data.relations.map((r) => (
        <li key={'r' + r.code}>
          {r.source} → {r.name} · {r.code} → {r.target} ·{' '}
          {r.exclusive ? (zh ? '互斥' : 'Exclusive') : zh ? '可并存' : 'Multiple'} {r.meaning}
        </li>
      ))}
      {data.attributes.map((a) => (
        <li key={'a' + a.code}>
          {a.source} · {a.name} · {a.code} · {a.value} {a.meaning}
        </li>
      ))}
    </ul>
  )
}
function RecordView({
  zh,
  title,
  data,
}: {
  zh: boolean
  title: string
  data: Receipt
}): React.JSX.Element {
  return (
    <section className="min-w-0 space-y-1 rounded-lg border p-3 break-words">
      <h4 className="font-medium">
        {title} · {actions[data.action][zh ? 0 : 1]} · {zh ? '修订' : 'Revision'} {data.revision}
      </h4>
      <p>
        {data.reason} · {data.recorded}
      </p>
      <p>
        {zh ? '操作号' : 'Operation'} <code>{data.operation}</code>
      </p>
      <Effects zh={zh} value={data.impact} />
      <Detail zh={zh} data={data.rule} />
    </section>
  )
}

type Prepared = { request: Change; impact: Impact }
type Work = DecisionWork<Command, Receipt>
function Review({
  staff,
  view,
  work,
  reload,
}: {
  staff: Staff
  view: Desk
  work: Work
  reload: () => void
}): React.JSX.Element {
  const { zh } = staff
  const [draft, setDraft] = useState(() => initial(view))
  const [editing, edit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, error] = useState<string>()
  const [pending, setPending] = useState<Prepared>()
  const [base, setBase] = useState(view.revision)
  const changed = base !== view.revision
  const index = zh ? 0 : 1
  async function prepare(input: Change): Promise<void> {
    if (busy || changed) return
    setBusy(true)
    error(undefined)
    try {
      const impact = await preview(staff, view.domain, input)
      setPending({ request: input, impact })
    } catch (e) {
      const status = e instanceof ApiClientError ? e.status : 0
      if ([401, 403, 404].includes(status)) work.close()
      else if (status === 409) {
        error(messages.conflict[index])
        reload()
      } else
        error(
          status === 422
            ? messages.invalid[index]
            : zh
              ? '预览暂不可用，请重查。'
              : 'Preview unavailable. Try again.',
        )
    } finally {
      setBusy(false)
    }
  }
  const target = { assignment: view.assignment, expected: view.revision }
  function save(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const parsed = definition.safeParse(draft)
    if (!parsed.success) {
      error(messages.invalid[index])
      return
    }
    void prepare({ ...target, action: 'save', rule: parsed.data })
  }
  if (changed)
    return (
      <section className="space-y-2">
        <p role="alert">{messages.conflict[index]}</p>
        {editing && <Detail zh={zh} data={draft} />}
        <button
          className="secondary-button"
          onClick={() => {
            setBase(view.revision)
            setPending(undefined)
            error(undefined)
            if (!editing) setDraft(initial(view))
          }}
        >
          {zh ? '已对照最新修订，重新预览' : 'Compare changes and preview again'}
        </button>
      </section>
    )
  if (pending) {
    const { request, impact } = pending
    return (
      <form
        className="space-y-3 rounded-lg border p-3"
        onSubmit={(e) => {
          e.preventDefault()
          const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim()
          if (!reason) {
            error(messages.invalid[index])
            return
          }
          void work.send({ ...request, reason, digest: impact.digest })
        }}
      >
        <h4 className="font-semibold">
          {actions[request.action][index]} · {zh ? '影响预览' : 'Preview'}
        </h4>
        {request.action === 'save' && <Detail zh={zh} data={request.rule} />}
        <Effects zh={zh} value={impact} />
        <p>
          {zh
            ? '新规则仅供后续采用。停用不抹去历史依据，重整须另行确认。'
            : 'Rules apply to new decisions. History stays intact. Reprocessing requires separate approval.'}
        </p>
        <label className="schema-field">
          {zh ? '办理理由' : 'Reason'}
          <textarea name="reason" required maxLength={500} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" required />
          {zh ? '已核对来源、时段与影响范围' : 'I checked the sources, dates and impact'}
        </label>
        {problem && <p role="alert">{problem}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="primary-button">
            {zh ? '确认' : 'Confirm '}
            {actions[request.action][index]}
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setPending(undefined)
              error(undefined)
            }}
          >
            {zh ? '返回核对' : 'Back to review'}
          </button>
        </div>
      </form>
    )
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      {editing ? (
        <form className="space-y-4" onSubmit={save}>
          <RuleEditor value={draft} onChange={setDraft} view={view} zh={zh} />
          <div className="flex flex-wrap gap-2">
            <button className="primary-button" type="submit">
              {zh ? '预览草稿' : 'Preview draft'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                edit(false)
                error(undefined)
              }}
            >
              {zh ? '收起编辑' : 'Close editor'}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {view.can_edit && (
            <button type="button" className="primary-button" onClick={() => edit(true)}>
              {zh ? '编辑规则' : 'Edit rules'}
            </button>
          )}
          {view.can_publish && view.draft && !view.contributed && (
            <button
              type="button"
              className="primary-button"
              onClick={() => void prepare({ ...target, action: 'publish' })}
            >
              {zh ? '预览发布' : 'Preview publication'}
            </button>
          )}
          {view.can_publish && view.active && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => void prepare({ ...target, action: 'retire' })}
            >
              {zh ? '预览停用' : 'Preview retirement'}
            </button>
          )}
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {busy && <p role="status">{zh ? '正在核对公开样本…' : 'Checking public samples…'}</p>}
    </fieldset>
  )
}

export function Rules({ staff, grant }: { staff: Staff; grant: Mandate }): React.JSX.Element {
  const { zh } = staff
  const { query, work } = useRules(staff, grant)
  const view = query.data
  if (denied(query.error) || work.issue === 'closed')
    return <p role="alert">{messages.closed[zh ? 0 : 1]}</p>
  const reload = (): void => {
    void query.refetch()
  }
  return (
    <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <h2 className="text-lg font-semibold">{zh ? '类型与规则' : 'Types and rules'}</h2>
      <Operation work={work} zh={zh} messages={messages} />
      {work.saved && (
        <RecordView zh={zh} title={zh ? '本人回执' : 'My receipt'} data={work.saved} />
      )}
      {query.isError ? (
        <button className="secondary-button" onClick={reload}>
          {zh ? '重新读取规则' : 'Reload rules'}
        </button>
      ) : !view ? (
        <p role="status">{zh ? '核对分派中…' : 'Checking assignment…'}</p>
      ) : (
        <>
          <p>
            {zh ? '当前修订' : 'Current revision'} {view.revision}
          </p>
          {view.active ? (
            <RecordView zh={zh} title={zh ? '已生效' : 'Active'} data={view.active} />
          ) : (
            <p>{zh ? '暂无生效规则。' : 'No active rules.'}</p>
          )}
          {view.draft && (
            <RecordView
              zh={zh}
              title={zh ? '待独立复核' : 'Awaiting independent review'}
              data={view.draft}
            />
          )}
          {!view.active && view.previous && (
            <RecordView
              zh={zh}
              title={
                zh
                  ? '已停用，可按前版编辑新草稿'
                  : 'Retired. Edit to propose the earlier rule again.'
              }
              data={view.previous}
            />
          )}
          {!work.busy && !work.outstanding && (
            <Review key={work.checkNumber} staff={staff} view={view} work={work} reload={reload} />
          )}
        </>
      )}
    </section>
  )
}
