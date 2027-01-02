import { useState, type FormEvent } from 'react'
import {
  Location,
  Title,
  PeriodText,
  FactValue,
  button,
  dateAt,
} from '@/components/common/object-evidence'
import { Status } from '@/components/common/object-view'
import { verdict } from '@/contracts/object-identities'
import type { Detail, Support, Instruction } from '@/contracts/object-assertions'
import type { Receipt as PublishedRule } from '@/contracts/object-rules'
import type { Desk, Work } from '../api/assertions'
import { DecisionFields, actions } from './identity-review'
import { CitationReader } from './source'
import { Proposal } from './proposal'

type Props = { desk: Desk; item: Detail; rule?: PublishedRule | null; work?: Work }
type Decide = { desk: Desk; item: Detail; source: Support; work: Work; read?: string }

function DecideSource({ desk, item, source, work, read }: Decide): React.JSX.Element {
  const { zh } = desk.staff
  const [invalid, mark] = useState(false)
  function submit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const reason = String(form.get('reason') ?? '').trim()
    if (!reason) {
      mark(true)
      return
    }
    const base = {
      reason,
      assignment: desk.grant.assignment,
      expected: item.revision,
      digest: item.digest,
      assertion: item.assertion,
      support: source.id,
    }
    const input: Instruction = read
      ? { ...base, action: verdict.parse(form.get('decision')), read, proposal: source.operation }
      : { ...base, action: 'withdraw' }
    void work.send(input)
  }
  return (
    <form className="space-y-3 rounded-lg border p-3" onSubmit={submit}>
      {read ? (
        <label className="schema-field">
          {zh ? '复核结论' : 'Review decision'}
          <select name="decision" required defaultValue="">
            <option disabled value="">
              {zh ? '核对后选择' : 'Check evidence first'}
            </option>
            {verdict.options.map((k) => (
              <option key={k} value={k}>
                {actions[k][zh ? 0 : 1]}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>
          {zh
            ? '仅撤回这份依据，其他有效依据单独核算。'
            : 'Only this source will be withdrawn. Remaining sources are evaluated independently.'}
        </p>
      )}
      <DecisionFields zh={zh} />
      {invalid && <p role="alert">{zh ? '请填写办理理由。' : 'Please enter a reason.'}</p>}
      <button className="primary-button" disabled={work.busy || !!work.outstanding}>
        {read ? (zh ? '确认复核' : 'Save review') : zh ? '确认撤回本项依据' : 'Confirm withdrawal'}
      </button>
    </form>
  )
}

export function Review({ desk, item, rule, work }: Props): React.JSX.Element {
  const { zh } = desk.staff
  const [selected, choose] = useState('')
  const active = rule && item.active && item.rule === rule.operation ? rule : null
  const enabled = work && !work.busy && !work.outstanding
  return (
    <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <Title zh={zh} item={item} />
      <PeriodText zh={zh} value={item} />
      <p>
        {item.predicate} · <Status zh={zh} item={item} />
      </p>
      <p className="text-sm">
        {zh ? '当前修订' : 'Revision'} {item.revision} · {zh ? '已同步至' : 'Projected through'}{' '}
        {item.adopted}
      </p>
      <details>
        <summary className="cursor-pointer py-2">
          {zh ? '核对对象与规则标识' : 'Check object and rule IDs'}
        </summary>
        <p>
          {item.subject}
          {item.target && ' → ' + item.target}
        </p>
        <p>
          {zh ? '规则' : 'Rule'} · {item.rule}
        </p>
        <p>
          {zh ? '事项' : 'Assertion'} · {item.assertion}
        </p>
      </details>
      {item.standard && <FactValue zh={zh} value={item.standard} />}
      {item.conflicts.length > 0 && (
        <p>
          {zh ? '互斥依据' : 'Overlapping claims'} · {item.conflicts.join(' / ')}
        </p>
      )}
      <ol className="divide-y">
        {item.evidence.map((src) => {
          const submitted = src.action === 'submit'
          const review = active && submitted && desk.grant.can_review && !src.own
          const correct = active && src.action === 'return' && desk.grant.can_edit
          const retract = desk.grant.can_publish && src.action === 'approve'
          return (
            <li className="space-y-2 py-3" key={src.id}>
              <p className="font-semibold">
                {src.stance === 'supports' ? (zh ? '支持' : 'Supports') : zh ? '反驳' : 'Disputes'}{' '}
                · {actions[src.action][zh ? 0 : 1]}
              </p>
              <Location zh={zh} source={src} />
              <p>{src.history[0].reason}</p>
              <details>
                <summary className="cursor-pointer py-2">
                  {zh ? '办理历史' : 'Decision history'} · {src.history.length}
                </summary>
                {src.history.map((h) => (
                  <p key={h.operation} className="my-2 text-sm">
                    {h.revision} · {actions[h.action][zh ? 0 : 1]} · {dateAt(h.recorded, zh)} ·{' '}
                    {h.reason} · {h.operation}
                  </p>
                ))}
              </details>
              {submitted && src.own && (
                <p>
                  {zh
                    ? '请由其他获准人员独立复核。'
                    : 'Another authorized reviewer must check this.'}
                </p>
              )}
              {work && (
                <>
                  <button
                    type="button"
                    className={button}
                    disabled={!enabled}
                    aria-pressed={src.id === selected}
                    onClick={() => choose(src.id === selected ? '' : src.id)}
                  >
                    {review
                      ? zh
                        ? '对照原文复核'
                        : 'Read and review'
                      : correct
                        ? zh
                          ? '按原行补正'
                          : 'Correct original line'
                        : zh
                          ? '核对原文'
                          : 'Check original'}
                  </button>
                  {retract && (
                    <button
                      type="button"
                      className={button}
                      disabled={!enabled}
                      aria-pressed={selected === 'withdraw/' + src.id}
                      onClick={() => choose('withdraw/' + src.id)}
                    >
                      {actions.withdraw[zh ? 0 : 1]}
                    </button>
                  )}
                  {retract && selected === 'withdraw/' + src.id && enabled && (
                    <DecideSource desk={desk} item={item} source={src} work={work} />
                  )}
                  {src.id === selected && enabled && (
                    <CitationReader desk={desk} exact={src}>
                      {(proof, line) =>
                        review ? (
                          <DecideSource
                            desk={desk}
                            item={item}
                            source={src}
                            work={work}
                            read={proof.operation}
                          />
                        ) : correct && active ? (
                          <Proposal
                            desk={desk}
                            claim={item}
                            rule={active}
                            proof={proof}
                            work={work}
                            line={line}
                            correction={src}
                          />
                        ) : null
                      }
                    </CitationReader>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ol>
      {active && desk.grant.can_edit && work && (
        <>
          <button
            type="button"
            className={button}
            disabled={!enabled}
            aria-pressed={selected === 'add'}
            onClick={() => choose(selected === 'add' ? '' : 'add')}
          >
            {zh ? '补充支持或反驳证据' : 'Add supporting or opposing evidence'}
          </button>
          {selected === 'add' && enabled && (
            <CitationReader desk={desk}>
              {(proof, line) => (
                <Proposal
                  desk={desk}
                  rule={active}
                  claim={item}
                  proof={proof}
                  line={line}
                  work={work}
                />
              )}
            </CitationReader>
          )}
        </>
      )}
    </section>
  )
}
