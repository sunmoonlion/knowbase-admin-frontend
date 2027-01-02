import { useState } from 'react'
import { Operation, problems } from '@/components/admin/operation'
import { button, input, Title, PeriodText } from '@/components/common/object-evidence'
import {
  ObjectBrowser,
  statusLabels,
  GraphFailure,
  Status,
  Paging,
  type Selection,
} from '@/components/common/object-view'
import type { Receipt } from '@/contracts/object-assertions'
import { states } from '@/contracts/object-identities'
import { denied } from '@/lib/api/use-decision'
import { useRuleDesk } from '../api/rules'
import { graph, useAction, useReview, useQueue, type Desk } from '../api/assertions'
import { actions } from './identity-review'
import { Restricted, CitationReader } from './source'
import { Proposal } from './proposal'
import { Review } from './review'

type Browse = Desk & { inspect: (id: string) => void }

function Statement({
  item,
  at,
  desk,
  inspect,
}: Selection & { desk: Desk; inspect: Browse['inspect'] }): React.JSX.Element {
  const result = useReview(desk, item.assertion, at)
  const zh = desk.staff.zh
  if (denied(result.error)) return <Restricted zh={zh} />
  if (result.isError) return <GraphFailure zh={zh} reload={() => void result.refetch()} />
  if (!result.data) return <p role="status">{zh ? '正在核对…' : 'Checking…'}</p>
  return (
    <>
      <Review desk={desk} item={result.data} />
      <button className={button} onClick={() => inspect(item.assertion)}>
        {zh ? '按当前修订办理' : 'Review latest revision'}
      </button>
    </>
  )
}

export function Registry({ staff, grant, inspect }: Browse): React.JSX.Element {
  const desk = { staff, grant }
  const { zh } = staff
  const rules = useRuleDesk(staff, grant)
  if (denied(rules.error)) return <Restricted zh={zh} />
  if (rules.isError) return <GraphFailure zh={zh} reload={() => void rules.refetch()} />
  if (!rules.data) return <p role="status">{zh ? '查询中…' : 'Loading…'}</p>
  const current = rules.data.active ?? rules.data.previous
  return (
    <ObjectBrowser
      zh={zh}
      api={graph(desk)}
      area={{ domain: grant.domain, entities: current?.rule.entities ?? [] }}
      detail={(v) => <Statement {...v} desk={desk} inspect={inspect} />}
    />
  )
}

const messages = {
  ...problems,
  invalid: [
    '请核对原文位置、时段、提案与办理理由。',
    'Check the location, term, proposal and reason.',
  ],
  conflict: [
    '证据、时段或修订发生变化，请重新核对。',
    'Evidence, term or revision changed. Check again.',
  ],
}
function Saved({
  value,
  zh,
  select,
}: {
  value: Receipt
  zh: boolean
  select: (k: string) => void
}): React.JSX.Element {
  return (
    <section className="space-y-2 rounded-lg border p-3 [overflow-wrap:anywhere]">
      <p role="status">
        {zh ? '办理回执' : 'Decision receipt'} · {actions[value.action][zh ? 0 : 1]} ·{' '}
        {value.operation}
      </p>
      <p>
        {zh ? '办理修订' : 'Decision revision'} {value.revision} ·{' '}
        {zh ? '查回时已同步至' : 'Projected at lookup'} {value.adopted}
      </p>
      <button className={button} onClick={() => select(value.assertion)}>
        {zh ? '查看当前事项' : 'Open current assertion'}
      </button>
    </section>
  )
}

export function Assertions({
  staff,
  grant,
  initial,
}: { initial: string } & Desk): React.JSX.Element {
  const d = { staff, grant }
  const { zh } = staff
  const [selected, choose] = useState(initial)
  const [creating, setCreating] = useState(false)
  const [waiting, limit] = useState(true)
  const [state, filter] = useState('')
  const [pages, page] = useState<string[]>([])
  function select(id: string): void {
    setCreating(false)
    choose(id)
  }
  const rules = useRuleDesk(staff, grant)
  const rows = useQueue(d, { waiting, state, cursor: pages.at(-1) })
  const result = useReview(d, selected)
  const work = useAction(d, select)
  const active = rules.data?.active
  const closed = work.issue === 'closed' || [rules, rows, result].some((r) => denied(r.error))
  const clear = () => {
    select('')
    page([])
  }
  if (closed)
    return (
      <>
        <Restricted zh={zh} />
        {work.outstanding && <p>{work.outstanding}</p>}
      </>
    )
  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <Operation zh={zh} work={work} messages={messages} />
      {work.saved && <Saved zh={zh} value={work.saved} select={select} />}
      {rules.isError || rows.isError ? (
        <GraphFailure
          zh={zh}
          reload={() => {
            page([])
            void rules.refetch()
            void rows.refetch()
          }}
        />
      ) : !rules.data || !rows.data ? (
        <p role="status">{zh ? '查询中…' : 'Loading…'}</p>
      ) : (
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <section
            className={(selected || creating ? 'hidden xl:block ' : '') + 'min-w-0 space-y-3'}
          >
            {active && grant.can_edit && (
              <button
                className="primary-button"
                disabled={work.busy || !!work.outstanding}
                onClick={() => {
                  choose('')
                  setCreating(true)
                }}
              >
                {zh ? '提出关系或属性' : 'Propose a relation or attribute'}
              </button>
            )}
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={waiting}
                onChange={(e) => {
                  clear()
                  filter('')
                  limit(e.target.checked)
                }}
              />
              {zh ? '仅看待复核' : 'Pending reviews only'}
            </label>
            {!waiting && (
              <label>
                {zh ? '办理状态' : 'State'}
                <select
                  className={input}
                  value={state}
                  onChange={(e) => {
                    clear()
                    filter(e.target.value)
                  }}
                >
                  <option value="">{zh ? '全部状态' : 'All states'}</option>
                  {states.options.map((s) => (
                    <option value={s} key={s}>
                      {statusLabels[s][zh ? 0 : 1]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!rows.data.items.length && (
              <p>{zh ? '当前没有匹配的事项。' : 'No matching assertions.'}</p>
            )}
            <ol className="divide-y">
              {rows.data.items.map((row) => (
                <li key={row.assertion}>
                  <button
                    className="block w-full space-y-2 rounded-lg p-3 text-left hover:bg-slate-500/10 aria-pressed:bg-sky-500/10"
                    aria-pressed={row.assertion === selected}
                    onClick={() => select(row.assertion)}
                  >
                    <Title item={row} zh={zh} />
                    <PeriodText value={row} zh={zh} />
                    <br />
                    <Status item={row} zh={zh} /> · {zh ? '修订' : 'Revision'} {row.revision}
                  </button>
                </li>
              ))}
            </ol>
            <Paging
              zh={zh}
              next={rows.data.next_cursor}
              pages={pages}
              change={(list) => {
                select('')
                page(list)
              }}
            />
          </section>
          <div className="min-w-0 space-y-3">
            {(selected || creating) && (
              <button className={button} onClick={() => select('')}>
                ← {zh ? '返回审核列表' : 'Back to review list'}
              </button>
            )}
            {creating && active && grant.can_edit && (
              <CitationReader key={active.operation + work.checkNumber} desk={d}>
                {(proof, line) => (
                  <Proposal desk={d} rule={active} proof={proof} work={work} line={line} />
                )}
              </CitationReader>
            )}
            {selected &&
              (result.isError ? (
                <GraphFailure zh={zh} reload={() => void result.refetch()} />
              ) : !result.data ? (
                <p role="status">{zh ? '读取中…' : 'Loading…'}</p>
              ) : (
                <Review
                  key={result.data.digest + work.checkNumber}
                  desk={d}
                  item={result.data}
                  rule={active}
                  work={work}
                />
              ))}
          </div>
        </div>
      )}
    </section>
  )
}
