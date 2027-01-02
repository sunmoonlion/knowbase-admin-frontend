import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  button,
  describe,
  FactValue,
  fieldNames,
  PeriodText,
} from '@/components/common/object-evidence'
import { graphOptions, suffix } from '@/lib/object-queries'
import { GraphFailure, Paging } from '@/components/common/object-view'
import {
  plan,
  reuse,
  type Plan,
  type Preview,
  type Support,
  type Detail,
} from '@/contracts/object-assertions'
import type { Receipt as PublishedRule, Rule } from '@/contracts/object-rules'
import { denied } from '@/lib/api/use-decision'
import { check, graph, useFacts, type Desk, type Result, type Work } from '../api/assertions'
import { DecisionFields } from './identity-review'
import { PeriodFields, periodInput } from './identity-period'
import { Restricted } from './source'

type Fields = {
  desk: Desk
  proof: Result
  line: number
  work: Work
  rule: PublishedRule
  claim?: Detail
  correction?: Support
}
type Choice = Rule['relations'][number] | Rule['attributes'][number]
function optionKey(value: Choice): string {
  return ('target' in value ? 'relation/' : 'attribute/') + value.code
}
type Comparison = { request: Plan; value: Preview }

function Choose({
  desk,
  name,
  type,
}: {
  desk: Desk
  name: 'subject' | 'target'
  type: string
}): React.JSX.Element {
  const { zh } = desk.staff
  const [q, find] = useState('')
  const [pages, page] = useState<string[]>([])
  const target = graph(desk)
  const url = '/records' + suffix({ entity: type, q, cursor: pages.at(-1) })
  const data = useQuery({
    ...graphOptions,
    queryKey: ['object', target.scope, url],
    queryFn: () => target.list(url),
  })
  const title = name === 'subject' ? (zh ? '主体' : 'Subject') : zh ? '目标' : 'Target'
  return (
    <div className="space-y-2">
      <label className="schema-field">
        {zh ? '查找' : 'Find '}
        {title} · {type}
        <input
          type="search"
          value={q}
          maxLength={200}
          onChange={(e) => {
            find(e.target.value)
            page([])
          }}
        />
      </label>
      {data.isError ? (
        <GraphFailure zh={zh} reload={() => void data.refetch()} />
      ) : !data.data ? (
        <p role="status">{zh ? '查询中…' : 'Searching…'}</p>
      ) : (
        <>
          <label className="schema-field">
            {title}
            <select name={name} key={url} required defaultValue="">
              <option value="" disabled>
                {zh ? '核对标识后选择' : 'Check identifier before selecting'}
              </option>
              {data.data.items.map((row) => (
                <option key={row.identity} value={row.identity}>
                  {row.label} · {row.namespace} · {row.identifier} · {row.identity.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {!data.data.items.length && (
            <p>{zh ? '当前范围没有可选对象。' : 'No available objects.'}</p>
          )}
          <Paging zh={zh} pages={pages} next={data.data.next_cursor} change={page} />
        </>
      )}
    </div>
  )
}

function Value({
  d,
  choice,
  proof,
  line,
}: {
  d: Desk
  choice: Choice
  proof: Result
  line: number
}): React.JSX.Element {
  const { zh } = d.staff
  const facts = useFacts(d, 'value' in choice && choice.value === 'fact' ? proof : undefined)
  if ('target' in choice) return <Choose desk={d} name="target" type={choice.target} />
  if (choice.value === 'fact') {
    const rows = facts.data?.filter((row) => row.line === line) ?? []
    return facts.isError ? (
      <GraphFailure zh={zh} reload={() => void facts.refetch()} />
    ) : rows.length ? (
      <fieldset className="space-y-3">
        <legend>{zh ? '选择本行的标准事实' : 'Select a fact from this line'}</legend>
        {rows.map((f) => (
          <label key={f.fact} className="flex gap-2">
            <input type="radio" name="fact" required value={f.fact} />
            <FactValue value={f} zh={zh} />
          </label>
        ))}
      </fieldset>
    ) : (
      <p>
        {zh
          ? '须引用获准表格同一行的标准事实。'
          : 'Cite a standard fact from the same approved table row.'}
      </p>
    )
  }
  return (
    <label className="schema-field">
      {zh ? '属性值' : 'Attribute value'} · {choice.value}
      {choice.value === 'boolean' ? (
        <select required name="value" defaultValue="">
          <option disabled value="">
            {zh ? '请选择' : 'Select'}
          </option>
          <option value="true">{zh ? '是' : 'Yes'}</option>
          <option value="false">{zh ? '否' : 'No'}</option>
        </select>
      ) : (
        <input
          name="value"
          type={choice.value === 'date' ? 'date' : 'text'}
          maxLength={200}
          required
        />
      )}
    </label>
  )
}
export function Proposal({
  desk: d,
  proof,
  line,
  work,
  rule,
  claim,
  correction,
}: Fields): React.JSX.Element {
  const { zh } = d.staff
  const def = rule.rule
  const [comparison, show] = useState<Comparison>()
  const [busy, wait] = useState(false)
  const [issue, warn] = useState<'invalid' | 'closed' | 'failed'>()
  const [key, choose] = useState(
    claim ? (claim.target ? 'relation/' : 'attribute/') + claim.predicate : '',
  )
  const allowed: Choice[] = [...def.relations, ...def.attributes]
  const choice = allowed.find((x) => optionKey(x) === key)
  if (issue === 'closed') return <Restricted zh={zh} />
  const problem = issue && (
    <p role="alert">
      {issue === 'invalid'
        ? zh
          ? '请核对对象、取值、原文位置与时间。'
          : 'Check objects, value, line and time.'
        : zh
          ? '未取得有效预览，请重新核对当前规则和版本。'
          : 'No valid preview. Check the rule and edition.'}
    </p>
  )
  async function compare(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault()
    if (!choice || busy) return
    const data = new FormData(e.currentTarget)
    const statement = claim
      ? reuse(claim)
      : {
          rule: rule.operation,
          subject: data.get('subject'),
          predicate: choice.code,
          target: data.get('target'),
          value:
            'value' in choice && choice.value !== 'fact'
              ? { kind: choice.value, value: data.get('value') }
              : null,
          fact: data.get('fact'),
          ...periodInput(data),
        }
    const result = plan.safeParse({
      assignment: d.grant.assignment,
      statement,
      read: proof.operation,
      line,
      stance: correction?.stance ?? data.get('stance'),
      replaces: correction?.id ?? null,
    })
    if (!result.success) {
      warn('invalid')
      return
    }
    wait(true)
    warn(undefined)
    try {
      const value = await check(d, result.data)
      const pos = value.position
      if (
        proof.pin !== pos.pin ||
        proof.edition !== pos.edition ||
        proof.field !== pos.field ||
        proof.part !== pos.part ||
        (claim && value.assertion !== claim.assertion)
      )
        throw new Error('Source changed')
      show({ request: result.data, value })
    } catch (error) {
      warn(error instanceof Error && denied(error) ? 'closed' : 'failed')
    } finally {
      wait(false)
    }
  }
  if (comparison) {
    const { request, value } = comparison
    const v = request.statement
    return (
      <form
        className="space-y-3 rounded-lg border p-3"
        onSubmit={(e) => {
          e.preventDefault()
          const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim()
          if (!reason) {
            warn('invalid')
            return
          }
          void work.send({
            ...request,
            action: 'submit',
            reason,
            expected: value.revision,
            digest: value.digest,
          })
        }}
      >
        <h4 className="font-semibold">{zh ? '核对本次提案' : 'Check this proposal'}</h4>
        <p>
          {describe(value.subject)} · {value.caption} ·{' '}
          {value.target ? describe(value.target) : (v.value?.value ?? v.fact)}
        </p>
        <p>
          {v.subject}
          {v.target && ' → ' + v.target}
        </p>
        <PeriodText zh={zh} value={{ ...v, zone: def.zone }} />
        <p>
          {request.stance === 'supports' ? (zh ? '支持' : 'Supports') : zh ? '反驳' : 'Disputes'} ·{' '}
          {fieldNames[proof.field][zh ? 0 : 1]} {proof.part + 1} · {zh ? '行' : 'Line'} {line}
        </p>
        <p>
          {zh ? '对照修订' : 'Compared revision'} {value.revision} · {zh ? '互斥冲突' : 'Overlaps'}{' '}
          {value.conflicts.length}
        </p>
        {value.conflicts.map((k) => (
          <p key={k}>{k}</p>
        ))}
        <DecisionFields zh={zh} />
        {problem}
        <div className="flex flex-wrap gap-2">
          <button className="primary-button" disabled={work.busy || !!work.outstanding}>
            {zh ? '确认送审' : 'Send for review'}
          </button>
          <button type="button" className={button} onClick={() => show(undefined)}>
            {zh ? '重新填写' : 'Edit again'}
          </button>
        </div>
      </form>
    )
  }
  return (
    <form className="min-w-0 space-y-3" onSubmit={(e) => void compare(e)}>
      {!claim && (
        <>
          <label className="schema-field">
            {zh ? '关系或属性' : 'Relation or attribute'}
            <select required value={key} onChange={(e) => choose(e.target.value)}>
              <option disabled value="">
                {zh ? '按当前规则选择' : 'Select a published type'}
              </option>
              {allowed.map((x) => (
                <option key={optionKey(x)} value={optionKey(x)}>
                  {x.name} · {x.source} {'target' in x ? '→ ' + x.target : '· ' + x.value}
                </option>
              ))}
            </select>
          </label>
          {choice && (
            <div key={key} className="min-w-0 space-y-3">
              <Choose desk={d} name="subject" type={choice.source} />
              <Value choice={choice} d={d} proof={proof} line={line} />
              <PeriodFields zh={zh} zone={def.zone} />
            </div>
          )}
        </>
      )}
      {correction ? (
        <p>{zh ? '补正同一提案与原文行。' : 'Correct this proposal at the original line.'}</p>
      ) : (
        <label className="schema-field">
          {zh ? '证据方向' : 'Evidence'}
          <select required name="stance" defaultValue="">
            <option disabled value="">
              {zh ? '请选择' : 'Choose'}
            </option>
            <option value="supports">{zh ? '支持' : 'Supports'}</option>
            <option value="disputes">{zh ? '反驳' : 'Disputes'}</option>
          </select>
        </label>
      )}
      {problem}
      <button
        className="primary-button"
        disabled={!choice || busy || work.busy || !!work.outstanding}
      >
        {zh ? '预览提案' : 'Preview proposal'}
      </button>
    </form>
  )
}
