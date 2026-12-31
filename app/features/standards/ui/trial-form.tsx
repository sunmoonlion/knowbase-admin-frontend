import { useState } from 'react'
import { examples, type Draft, type Trial } from '@/contracts/standards'
import type { Work } from '../api/standards'
import { reason } from './field-view'

const names = {
  normal: ['正数', 'Positive'],
  negative: ['负数', 'Negative'],
  zero: ['零', 'Zero'],
  missing: ['缺失', 'Missing'],
  boundary: ['精度边界', 'Precision boundary'],
  history: ['原表复核', 'Historical source'],
}
type Name = keyof typeof names
const cases: Name[] = [...examples, 'history']
const number = '-?(0|[1-9][0-9]{0,23})([.][0-9]{1,6})?'

export function TrialResults({ trial, zh }: { trial: Trial; zh: boolean }) {
  const language = zh ? 0 : 1
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">
        {zh ? '第 ' + trial.version + ' 版试算' : 'Trial for revision ' + trial.version} ·{' '}
        {trial.passed
          ? zh
            ? '全部符合预期'
            : 'All checks passed'
          : zh
            ? '有差异，暂不可发布'
            : 'Differences remain'}
      </h3>
      <div className="grid gap-3 lg:grid-cols-2">
        {cases.map((key) => {
          const c = trial.checks[key]
          return (
            <div key={key} className="space-y-1 rounded-md border p-3 tabular-nums">
              <p className="font-semibold">
                {names[key][language]} ·{' '}
                {c.passed ? (zh ? '符合' : 'Matched') : zh ? '不符' : 'Mismatch'}
              </p>
              <p>
                {zh ? '输入' : 'Inputs'} ·{' '}
                {c.values.map((value) => value ?? (zh ? '缺失' : 'Missing')).join(' / ')}
              </p>
              <p>
                {zh ? '原行' : 'Rows'} · {c.rows.join(' / ')}
              </p>
              <p>
                {zh ? '原规则' : 'Prior rule'} · {c.old ?? reason(c.old_issue, zh)}
              </p>
              <p>
                {zh ? '候选规则' : 'Candidate'} · {c.new ?? reason(c.issue, zh)}
              </p>
              <p>
                {zh ? '预期' : 'Expected'} · {c.expected ?? (zh ? '缺项' : 'Unavailable')}
              </p>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function TrialForm({
  draft,
  work,
  zh,
  unit,
}: {
  draft: Draft
  work: Work
  zh: boolean
  unit: string
}) {
  const [missing, setMissing] = useState(0)
  const [noSourceValue, setNoSourceValue] = useState(false)
  const language = zh ? 0 : 1
  const inputs = draft.rule.inputs
  return (
    <form
      className="space-y-4 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault()
        const f = new FormData(event.currentTarget)
        const get = (name: string) => String(f.get(name) ?? '').trim() || null
        const samples = Object.fromEntries(
          examples.map((name) => [
            name,
            {
              values: inputs.map((_, i) => get(name + '-' + i)),
              expected: get(name + '-expected'),
            },
          ]),
        )
        void work.send({
          kind: 'trial',
          data: {
            draft: draft.draft,
            digest: draft.digest,
            version: draft.version,
            samples,
            history: get('history-expected'),
          },
        })
      }}
    >
      <h3 className="font-semibold">{zh ? '用独立预期试算' : 'Test independent expectations'}</h3>
      <p>
        {zh
          ? '分别填写原单位的输入和标准单位的预期。缺失项保留为空。历史样本直接取本表，不改正式值。'
          : 'Enter inputs in source units and expected values in standard units. The historical case uses this table. Official values remain unchanged.'}
      </p>
      {cases.map((name) => (
        <fieldset
          key={name}
          className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2"
          disabled={work.busy || !!work.outstanding}
        >
          <legend className="px-1 font-medium">{names[name][language]}</legend>
          {name === 'boundary' && (
            <p className="sm:col-span-2">
              {zh
                ? '至少一个输入的绝对值为 0.000001 或不小于 10¹⁸。'
                : 'Use an absolute value of 0.000001 or at least 10¹⁸ for one input.'}
            </p>
          )}
          {name === 'history' && (
            <label>
              <input
                type="checkbox"
                checked={noSourceValue}
                onChange={(e) => setNoSourceValue(e.target.checked)}
              />{' '}
              {zh ? '预计原表仍有缺项' : 'Expect an unresolved historical value'}
            </label>
          )}
          {name === 'missing' && inputs.length > 1 && (
            <label className="schema-field">
              {zh ? '缺失的输入' : 'Missing input'}
              <select value={missing} onChange={(e) => setMissing(Number(e.target.value))}>
                {inputs.map((x, i) => (
                  <option value={i} key={x.label}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {name !== 'history' &&
            inputs.map((input, i) =>
              name === 'missing' && i === missing ? (
                <p key={i}>
                  {input.label} · {zh ? '缺失，不补零' : 'Missing, left blank'}
                </p>
              ) : (
                <label className="schema-field min-w-0" key={i}>
                  {names[name][language]} · {input.label}（{input.unit}）
                  <input
                    name={name + '-' + i}
                    required
                    pattern={number}
                    autoComplete="off"
                    maxLength={32}
                  />
                </label>
              ),
            )}
          {name === 'missing' || (name === 'history' && noSourceValue) ? (
            <p>{zh ? '预期缺项' : 'Expect no value'}</p>
          ) : (
            <label className="schema-field min-w-0">
              {names[name][language]} · {zh ? '预期' : 'Expected'}（{unit}）
              <input
                name={name + '-expected'}
                required
                pattern={number}
                autoComplete="off"
                maxLength={32}
              />
            </label>
          )}
        </fieldset>
      ))}
      <button type="submit" className="primary-button" disabled={work.busy || !!work.outstanding}>
        {zh ? '按本版试算' : 'Run trial'}
      </button>
    </form>
  )
}
