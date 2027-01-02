import { useState } from 'react'
import { Operation, problems } from '@/components/admin/operation'
import { statuses, type Batch, type Instruction, type Result } from '@/contracts/object-identities'
import type { Mandate } from '@/contracts/object-rules'
import { denied } from '@/lib/api/use-decision'
import { useIdentities, type Filters } from '../api/identities'
import type { Staff } from '../api/rules'
import { actions, DecisionFields, IdentityComparison, states } from './identity-review'

const messages = {
  ...problems,
  invalid: [
    '请核对标识、适用时段、来源和理由。',
    'Check the identifier, dates, source and reason.',
  ],
  conflict: [
    '修订或证据有变，或时段与已有身份重叠。请比对后再办。',
    'Review the latest evidence, revision and any overlapping dates.',
  ],
}

function Progress({ zh, value: v }: { zh: boolean; value: Batch['coverage'] }): React.JSX.Element {
  return (
    <p className="text-sm">
      {zh ? '登记' : 'Registered'} {v.registered} · {zh ? '已核对' : 'Checked'} {v.examined} ·{' '}
      {zh ? '等待处理' : 'Queued'} {v.queued} · {zh ? '已停止' : 'Stopped'} {v.stopped}
    </p>
  )
}
function Record({
  zh,
  value: v,
  open,
}: {
  zh: boolean
  value: Result
  open: (id: string) => void
}): React.JSX.Element {
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="font-semibold">
        {zh ? '本人回执' : 'My receipt'} · {actions[v.action][zh ? 0 : 1]}{' '}
        {v.revision && (
          <>
            · {zh ? '修订' : 'Revision'} {v.revision}
          </>
        )}
      </h3>
      <p>
        {zh ? '操作号' : 'Operation'} <code>{v.operation}</code>
      </p>
      <p className="text-sm">
        {v.recorded} · {zh ? '规则' : 'Rule'} {v.rule}
      </p>
      {v.coverage && <Progress zh={zh} value={v.coverage} />}
      {v.identity && (
        <p>
          {zh ? '对象标识' : 'Object ID'} <code>{v.identity}</code>
        </p>
      )}
      {v.candidate && (
        <button
          className="secondary-button"
          onClick={() => {
            if (v.candidate) open(v.candidate)
          }}
        >
          {zh ? '回到此项' : 'Reopen case'}
        </button>
      )}
    </section>
  )
}
function Register({
  zh,
  grant,
  view,
  send,
}: {
  zh: boolean
  grant: Mandate
  view: Batch
  send: (v: Instruction) => void
}): React.JSX.Element {
  const [target, set] = useState<Batch>()
  const ready = target?.preview
  if (!view.rule || !view.preview) return <p>{zh ? '暂无生效规则。' : 'No active rules.'}</p>
  if (!view.preview.editions.length)
    return <p>{zh ? '当前没有待登记版本。' : 'No editions await registration.'}</p>
  if (!grant.can_edit)
    return <p>{zh ? '仅维护岗可登记既有版本。' : 'Only assigned editors can register editions.'}</p>
  if (!ready || !target.rule)
    return (
      <button className="secondary-button" onClick={() => set(view)}>
        {zh ? '核对既有版本' : 'Review existing editions'}
      </button>
    )
  const changed = ready.digest !== view.preview.digest
  return (
    <form
      className="space-y-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
        if (target.rule && !changed && reason)
          send({
            action: 'scan',
            assignment: grant.assignment,
            rule: target.rule,
            digest: ready.digest,
            reason,
          })
      }}
    >
      <h3 className="font-semibold">
        {zh ? '本批核对' : 'This batch'} · {ready.editions.length}{' '}
        {ready.more && (zh ? ' · 另有后续版本' : ' · More editions remain')}
      </h3>
      <p>
        {zh
          ? '只匹配已发布规则允许的原件标识。无需模型，不产生模型费用。'
          : 'Check only identifiers allowed by this rule. No model use or model charges.'}
      </p>
      {changed ? (
        <p role="alert">{messages.conflict[zh ? 0 : 1]}</p>
      ) : (
        <>
          <ul className="divide-y">
            {ready.editions.map((e) => (
              <li className="py-2 text-sm" key={e.edition}>
                {e.channel} · {e.publication ?? e.material} · {zh ? '版本' : 'Version'} {e.version}{' '}
                · {e.disclosed ?? (zh ? '披露日期待核' : 'Disclosure date unknown')}
                <details>
                  <summary>{zh ? '版本标识' : 'Edition ID'}</summary>
                  <code>{e.edition}</code>
                </details>
              </li>
            ))}
          </ul>
          <DecisionFields zh={zh} scan />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!changed && (
          <button type="submit" className="primary-button">
            {zh ? '确认登记' : 'Confirm registration'}
          </button>
        )}
        <button type="button" className="secondary-button" onClick={() => set(undefined)}>
          {zh ? '返回列表' : 'Back to list'}
        </button>
      </div>
    </form>
  )
}

export function Identities({ staff, grant }: { staff: Staff; grant: Mandate }): React.JSX.Element {
  const { zh } = staff
  const index = zh ? 0 : 1
  const [filters, set] = useState<Filters>({ q: '', status: '', page: 1 })
  const [selected, open] = useState('')
  const { list, work, detail, refresh } = useIdentities(staff, grant, filters, selected)
  const view = list.data
  const locked = work.busy || !!work.outstanding
  if (denied(list.error) || work.issue === 'closed')
    return <p role="alert">{messages.closed[index]}</p>
  const back = () => open('')
  return (
    <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <h2 className="text-lg font-semibold">{zh ? '身份核对' : 'Identity review'}</h2>
      <Operation zh={zh} work={work} messages={messages} />
      {work.saved && <Record zh={zh} value={work.saved} open={open} />}
      <div className="flex flex-wrap gap-2">
        {selected && (
          <button className="secondary-button" onClick={back}>
            {zh ? '返回候选列表' : 'Back to candidates'}
          </button>
        )}
        <button
          className="secondary-button"
          disabled={work.busy || list.isFetching || detail.isFetching}
          onClick={() => void refresh()}
        >
          {zh ? '刷新核对结果' : 'Refresh results'}
        </button>
      </div>
      {list.isError || (selected && detail.isError) ? (
        <p role="alert">
          {denied(detail.error)
            ? messages.closed[index]
            : zh
              ? '读取失败，请刷新核对结果。'
              : 'Unable to load. Refresh the results.'}
        </p>
      ) : !view || (selected && !detail.data) ? (
        <p role="status">{zh ? '正在核对来源…' : 'Checking sources…'}</p>
      ) : work.outstanding ? null : (
        <fieldset
          disabled={locked || list.isFetching || detail.isFetching}
          className="min-w-0 space-y-4"
        >
          {selected && detail.data ? (
            <IdentityComparison
              key={selected}
              staff={staff}
              grant={grant}
              value={detail.data}
              send={(v) => void work.send(v)}
            />
          ) : (
            <>
              {view.rule && (
                <section className="space-y-1">
                  <p>
                    {zh ? '规则修订' : 'Rule revision'} {view.revision} · {view.rule}
                  </p>
                  <Progress zh={zh} value={view.coverage} />
                </section>
              )}
              <Register zh={zh} view={view} grant={grant} send={(v) => void work.send(v)} />
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  const data = new FormData(event.currentTarget)
                  const state = statuses.safeParse(data.get('state'))
                  set({
                    q: String(data.get('identifier') ?? '').trim(),
                    status: state.success ? state.data : '',
                    page: 1,
                  })
                }}
              >
                <label className="schema-field min-w-0 grow">
                  {zh ? '来源标识' : 'Source identifier'}
                  <input name="identifier" type="search" maxLength={200} defaultValue={filters.q} />
                </label>
                <label className="schema-field">
                  {zh ? '核对状态' : 'Status'}
                  <select name="state" defaultValue={filters.status}>
                    <option value="">{zh ? '全部' : 'All'}</option>
                    {statuses.options.map((s) => (
                      <option key={s} value={s}>
                        {states[s][index]}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" className="secondary-button">
                  {zh ? '筛选候选' : 'Filter candidates'}
                </button>
              </form>
              {!view.items.length && <p>{zh ? '暂无可见候选。' : 'No visible candidates.'}</p>}
              <ul className="divide-y">
                {view.items.map((v) => (
                  <li
                    key={v.candidate}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {v.identifier} · {v.entity}
                      </p>
                      <p className="text-sm">
                        {v.namespace} · {zh ? '版本' : 'Version'} {v.version} ·{' '}
                        {states[v.status][index]} · {zh ? '修订' : 'Revision'} {v.revision}
                      </p>
                      <p className="text-xs break-all">
                        {zh ? '版本标识' : 'Edition ID'} · {v.edition}
                      </p>
                    </div>
                    <button className="secondary-button" onClick={() => open(v.candidate)}>
                      {zh ? '比对证据' : 'Compare evidence'}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  className="secondary-button"
                  disabled={filters.page <= 1}
                  onClick={() => set({ ...filters, page: filters.page - 1 })}
                >
                  {zh ? '上一页' : 'Previous'}
                </button>
                <span>{filters.page}</span>
                <button
                  className="secondary-button"
                  disabled={!view.more}
                  onClick={() => set({ ...filters, page: filters.page + 1 })}
                >
                  {zh ? '下一页' : 'Next'}
                </button>
              </div>
            </>
          )}
        </fieldset>
      )}
    </section>
  )
}
