import { useState } from 'react'
import type { Choices, Comparison, Mapping, Citation, Definition } from '@/contracts/standards'
import type { Work } from '../api/standards'
import { Binding } from './field-view'
import { initial } from '../model/draft'
import { MappingReview } from './mapping-review'
import { TrialForm, TrialResults } from './trial-form'

type Props = { data: Comparison; options: Choices; work: Work; zh: boolean }
const formulas = {
  copy: ['单行换算', 'Convert row'],
  sum: ['合计', 'Sum'],
  difference: ['首行减第二行', 'Subtract second from first'],
}

export function Description({
  rule,
  meaning,
  option,
  zh,
}: {
  rule: Mapping
  meaning: Citation | null
  option?: Definition
  zh: boolean
}) {
  return (
    <div className="space-y-1 rounded-lg border p-3">
      <p>
        {rule.document} · {rule.subject ?? (zh ? '全部适用主体' : 'All eligible entities')} ·{' '}
        {rule.statement}
      </p>
      <p>
        {rule.start} — {rule.until ?? (zh ? '长期' : 'No end date')} · {zh ? '排除' : 'Exclude'}{' '}
        {rule.except_on.join(' / ') || '—'}
      </p>
      <p>
        {rule.inputs.map((i) => i.label + '（' + i.unit + '）').join(' / ')} → {rule.target}
      </p>
      <p>
        {formulas[rule.formula][zh ? 0 : 1]} · {zh ? '保留小数位' : 'Decimal places'}{' '}
        {rule.precision}
      </p>
      <p>{rule.reason}</p>
      {meaning && <Binding pin={meaning} option={option} zh={zh} />}
    </div>
  )
}

export function MappingForm(props: Props) {
  const { data, options, work, zh } = props
  const current = options.revision?.current
  const [base, setBase] = useState(() => ({
    draft: current,
    rule: initial(props),
    release: options.base,
  }))
  const [rule, setRule] = useState(base.rule)
  const [meaning, setMeaning] = useState<Citation | null>(current?.meaning ?? null)
  const selected = options.definitions.find(
    (d) =>
      d.pin.publication === meaning?.publication &&
      d.pin.digest === meaning.digest &&
      d.code === rule.target,
  )
  const [exceptions, setExceptions] = useState(rule.except_on.join(', '))
  const [broad, setBroad] = useState(false)
  const patch = (delta: Partial<Mapping>) => setRule((value) => ({ ...value, ...delta }))
  const conflict = base.draft?.operation !== current?.operation || base.release !== options.base
  const outdated = !!current && !options.current
  const dirty =
    outdated ||
    meaning?.publication !== base.draft?.meaning?.publication ||
    JSON.stringify(rule) !== JSON.stringify(base.rule)
  const unit = selected?.unit ?? '—'
  const lock = work.busy || !!work.outstanding
  const choices = options.inputs.filter((i) => i.label !== data.field.raw.label)
  const editable =
    options.can_draft &&
    !!data.document &&
    !!data.subject &&
    data.field.raw.consolidation === 'consolidated' &&
    !!data.field.raw.period_end
  const able = editable && options.definitions.length > 0
  function discard() {
    const updated = initial(props)
    setBase({ draft: current, rule: updated, release: options.base })
    setRule(updated)
    setMeaning(current?.meaning ?? null)
    setExceptions(updated.except_on.join(', '))
    setBroad(false)
  }
  return (
    <div className="space-y-4">
      <h3 className="font-semibold">
        {zh ? '映射草稿' : 'Mapping draft'} · {options.base} · {zh ? '科目版' : 'Account version'}{' '}
        {options.account_revision}
      </h3>
      {conflict && (
        <section className="space-y-2">
          <p role="alert">
            {zh
              ? '草稿或现行规则已变更。请对照双方内容，未保存的输入仍在本页。'
              : 'The draft or rule changed. Compare both versions before replacing your input.'}
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <div>
              {zh ? '本人输入' : 'Your input'}
              <Description rule={rule} meaning={meaning} zh={zh} />
            </div>
            {current && (
              <div>
                {zh ? '当前草稿' : 'Current revision'} {current.version}
                <Description rule={current.rule} meaning={current.meaning} zh={zh} />
              </div>
            )}
          </div>
          <button type="button" className="secondary-button" onClick={discard}>
            {zh ? '放弃本人输入，载入当前修订' : 'Discard my input and load current revision'}
          </button>
        </section>
      )}
      {!options.definitions.length && (
        <p role="status">
          {zh
            ? '当前没有期间、表格和维度均符合的已发布含义。请先核对业务含义。'
            : 'No published definition fits this period, statement and dimensions. Review the definition first.'}
        </p>
      )}
      {meaning && !selected && (
        <p role="alert">
          {zh
            ? '所选含义已失效。修订时请重新选择。'
            : 'This definition is no longer available. Choose a new one when revising.'}
        </p>
      )}
      {!able ? (
        <>
          {!editable && (
            <p>
              {zh
                ? '当前权限或原行依据不足，只可核对，不能修订。'
                : 'Read only. Check permissions and source evidence.'}
            </p>
          )}
          {current && !conflict && (
            <Description rule={current.rule} meaning={current.meaning} option={selected} zh={zh} />
          )}
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (conflict || lock || !selected) return
            void work.send({
              kind: 'draft',
              data: {
                draft: base.draft?.draft ?? null,
                version: base.draft?.version ?? 0,
                row: data.field.raw.id,
                table_digest: data.field.table_digest,
                base: base.release,
                rule,
                meaning: selected.pin,
              },
            })
          }}
        >
          <fieldset disabled={lock || conflict} className="grid min-w-0 gap-3 sm:grid-cols-2">
            <legend>
              {current
                ? (zh ? '从草稿版 ' : 'Draft ') + current.version
                : zh
                  ? '从本表字段起草'
                  : 'Draft from this field'}
            </legend>
            <p className="mt-2 sm:col-span-2">
              {rule.document} · {rule.statement} · {rule.inputs[0].label}（{rule.inputs[0].unit}） ·{' '}
              {zh ? '合并口径' : 'Consolidated'}
            </p>
            <label className="schema-field min-w-0">
              {zh ? '适用主体' : 'Entity scope'}
              <select
                value={rule.subject ?? ''}
                onChange={(e) => {
                  patch({ subject: e.target.value || null })
                  setBroad(false)
                }}
              >
                <option value={data.subject ?? ''}>{data.subject}</option>
                <option value="">
                  {zh ? '同类报表的全部主体' : 'All entities using this document type'}
                </option>
              </select>
            </label>
            <label className="schema-field min-w-0">
              {zh ? '共享科目与业务含义修订' : 'Shared account and definition revision'}
              <select
                required
                value={selected?.pin.publication ?? ''}
                onChange={(e) => {
                  const choice = options.definitions.find(
                    (d) => d.pin.publication === e.target.value,
                  )
                  setMeaning(choice?.pin ?? null)
                  patch({ target: choice?.code ?? '' })
                }}
              >
                <option value="">{zh ? '按含义选择' : 'Select by meaning'}</option>
                {options.definitions.map((x) => (
                  <option key={x.pin.publication} value={x.pin.publication}>
                    {x.name} · {x.code}（{x.unit}） · {x.revision} · {x.pin.publication.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <div className="sm:col-span-2">
                <Binding pin={selected.pin} option={selected} zh={zh} />
              </div>
            )}
            {!rule.subject && (
              <label className="sm:col-span-2">
                <input
                  type="checkbox"
                  checked={broad}
                  required
                  onChange={(e) => setBroad(e.target.checked)}
                />{' '}
                {zh ? '已核对全部适用主体的口径' : 'I checked applicability across these entities'}
              </label>
            )}
            <label className="schema-field min-w-0">
              {zh ? '适用起日' : 'First period end'}
              <input
                required
                type="date"
                value={rule.start}
                onChange={(e) => patch({ start: e.target.value })}
              />
            </label>
            <label className="schema-field min-w-0">
              {zh ? '适用止日（可选）' : 'Last period end (optional)'}
              <input
                type="date"
                value={rule.until ?? ''}
                onChange={(e) => patch({ until: e.target.value || null })}
              />
            </label>
            <label className="schema-field min-w-0">
              {zh ? '转换方式' : 'Calculation'}
              <select
                value={rule.formula}
                onChange={(e) => {
                  const formula = e.target.value as Mapping['formula']
                  patch({
                    formula,
                    inputs:
                      formula === 'copy'
                        ? rule.inputs.slice(0, 1)
                        : rule.inputs.length === 1
                          ? [...rule.inputs, { label: '', unit: '' }]
                          : formula === 'difference'
                            ? rule.inputs.slice(0, 2)
                            : rule.inputs,
                  })
                }}
              >
                {Object.entries(formulas).map(([key, label]) => (
                  <option value={key} key={key} disabled={key !== 'copy' && !choices.length}>
                    {label[zh ? 0 : 1]}
                  </option>
                ))}
              </select>
            </label>
            <label className="schema-field min-w-0">
              {zh ? '小数位数（四舍五入）' : 'Decimal places (half up)'}
              <select
                value={rule.precision}
                onChange={(e) => patch({ precision: Number(e.target.value) })}
              >
                {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                  <option value={n} key={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {rule.inputs.slice(1).map((item, i) => (
              <label key={i} className="schema-field min-w-0">
                {zh ? '输入行 ' : 'Input '}
                {i + 2}
                <select
                  required
                  value={item.label}
                  onChange={(e) => {
                    const input = choices.find((c) => c.label === e.target.value)
                    if (input)
                      patch({ inputs: rule.inputs.map((x, n) => (n === i + 1 ? input : x)) })
                  }}
                >
                  <option value="">{zh ? '选择同一表内的原行' : 'Select a source row'}</option>
                  {choices.map((option, n) => (
                    <option
                      key={n}
                      value={option.label}
                      disabled={rule.inputs.some(
                        (other, k) => other.label === option.label && k !== i + 1,
                      )}
                    >
                      {option.label}（{option.unit}）
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {rule.formula === 'sum' && (
              <div className="reference-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={rule.inputs.length >= Math.min(8, choices.length + 1)}
                  onClick={() => patch({ inputs: [...rule.inputs, { label: '', unit: '' }] })}
                >
                  {zh ? '加一行' : 'Add input'}
                </button>
                <button
                  type="button"
                  disabled={rule.inputs.length <= 2}
                  onClick={() => patch({ inputs: rule.inputs.slice(0, -1) })}
                >
                  {zh ? '移除末行' : 'Remove last'}
                </button>
              </div>
            )}
            <label className="schema-field min-w-0 sm:col-span-2">
              {zh
                ? '排除的期末日（多个日期用逗号隔开）'
                : 'Excluded period end dates (comma separated)'}
              <input
                value={exceptions}
                placeholder="YYYY-MM-DD"
                onChange={(e) => {
                  setExceptions(e.target.value)
                  patch({
                    except_on: e.target.value
                      .split(/[,，]/)
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                }}
              />
            </label>
            <label className="schema-field min-w-0 sm:col-span-2">
              {zh ? '口径及依据' : 'Rationale and evidence'}
              <textarea
                value={rule.reason}
                required
                maxLength={500}
                onChange={(e) => patch({ reason: e.target.value })}
              />
            </label>
            <div className="reference-actions sm:col-span-2">
              <button
                type="submit"
                className="primary-button"
                disabled={!selected || (!!current && !dirty)}
              >
                {zh ? '保存草稿' : 'Save draft'}
              </button>
              {dirty && (
                <button type="button" className="secondary-button" onClick={discard}>
                  {zh ? '取消修改' : 'Cancel changes'}
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
      {outdated && !conflict && (
        <section className="space-y-3">
          <p role="status">
            {zh
              ? '原修订仅供查证。核对现行规则与含义，保存新修订后才能重新试算。'
              : 'Previous revision. Check the active rule and definition, then save a new revision before running a new trial.'}
          </p>
          {able && <Description rule={current.rule} meaning={current.meaning} zh={zh} />}
        </section>
      )}
      {options.revision?.trial && !conflict && (outdated || !dirty) && (
        <TrialResults trial={options.revision.trial} zh={zh} />
      )}
      {current && !dirty && !conflict && selected && (
        <>
          {options.revision?.trial?.passed &&
            options.revision.trial.checks.history.new !== null &&
            current.base === options.base && (
              <MappingReview
                key={options.revision.trial.operation + work.checkNumber}
                draft={current}
                trial={options.revision.trial}
                work={work}
                zh={zh}
              />
            )}
          {able && (
            <TrialForm key={current.digest} draft={current} zh={zh} work={work} unit={unit} />
          )}
        </>
      )}
    </div>
  )
}
