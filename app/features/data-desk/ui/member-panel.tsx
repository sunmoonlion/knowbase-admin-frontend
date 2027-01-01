'use client'

import { useState } from 'react'
import { randomUUID } from '@/lib/browser/random-uuid'
import { identityField } from '@/lib/identity-field'
import {
  members,
  clear,
  type Comparison,
  type Proposal,
  type Preview,
  type Result,
} from '../api/members'
import { useReview, type Scope } from '../api/review'
import { ReviewLookup, ReviewNotice } from './review-lookup'

const btn = 'min-h-10 rounded-md border px-3 text-sm disabled:opacity-50'
const field = 'block min-h-10 w-full rounded-md border bg-background px-2'
const problems: Record<string, [string, string]> = {
  prior_pending: ['先核对前一版的事实', 'Review the prior version first'],
  empty_table: ['没有可核对的原行', 'No original rows'],
  missing: ['缺少', 'Missing'],
  invalid: ['请查原始值', 'Check source value'],
  mismatch: ['与发布依据不符', 'Does not match the publication'],
  duplicate: ['编号重复', 'Duplicate number'],
  conflict: ['与已核事实冲突', 'Conflicts with a verified record'],
}
function issue(code: string, zh: boolean) {
  const [problem, key] = code.split(':')
  return [problems[problem]?.[zh ? 0 : 1] ?? problem, key && identityField(key, zh)]
    .filter(Boolean)
    .join(' · ')
}

function Summary({ data, zh }: { data: Comparison; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  return (
    <div className="space-y-1 text-sm">
      <p>
        {t('共', 'Total')} {data.total} · {t('新增', 'New')} {data.new} ·{' '}
        {t('同项同值', 'Unchanged')} {data.same} · {t('更正', 'Corrected')} {data.corrected}
      </p>
      <p>
        {t('空值', 'Blank values')} {data.empty} · {t('较前版未列', 'Removed since prior version')}{' '}
        {data.omitted}
      </p>
      {Object.entries(data.issues).map(([key, n]) => (
        <p className="font-medium" key={key}>
          {issue(key, zh)} × {n}
        </p>
      ))}
    </div>
  )
}

function Receipt({ data, zh }: { data: Result; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  return (
    <section role="status" className="space-y-2 rounded-md border p-3 text-sm wrap-anywhere">
      <h3 className="font-semibold">
        {data.confirmed
          ? t('已核准本表事实', 'Records verified')
          : t('已记录差异，原事项仍待核', 'Differences recorded. Review remains open.')}
      </h3>
      <p>
        {t('操作号', 'Receipt')} {data.operation}
      </p>
      <p>
        {t('事项', 'Case')} {data.case} · {t('修订', 'Revision')} {data.revision}
      </p>
      <p>
        {t('资料', 'Material')} {data.material} · v{data.version} · {t('表', 'Sheet')}{' '}
        {data.sheet + 1} · {data.kind} · {t('规则修订', 'Rule revision')} {data.policy}
      </p>
      <Summary data={data} zh={zh} />
    </section>
  )
}

function Rows({ data, zh }: { data: Preview; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  return (
    <ol className="divide-y">
      {data.rows.map((r) => (
        <li key={r.position} className="space-y-1 py-2 text-sm">
          <p className="font-medium">
            {t('原行', 'Original row')} {r.position} · {r.value ?? t('空白', 'Blank')} {r.unit}
            {r.number && (
              <>
                {' '}
                · {t('原始编号', 'Original number')} {r.number}
              </>
            )}
          </p>
          <p>
            {Object.entries(r.terms)
              .map(([k, v]) => identityField(k, zh) + ' ' + v)
              .join(' · ')}
          </p>
          {r.fact && (
            <p>
              {t('事实号', 'Fact')} {r.fact}
            </p>
          )}
          {r.previous && (
            <p>
              {t('前版原行', 'Prior row')} {r.previous_row} ·{' '}
              {r.previous_value ?? t('空白', 'Blank')} · {r.previous}
            </p>
          )}
          {r.issues.length > 0 && (
            <p className="font-medium">{r.issues.map((k) => issue(k, zh)).join(' / ')}</p>
          )}
        </li>
      ))}
    </ol>
  )
}

export function MemberPanel({ zh, ...scope }: Scope & { zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [sheet, setSheet] = useState(0)
  const [selected, setKind] = useState('')
  const state = useReview(scope, members, sheet)
  const { query, check, pending, busy, result, problem } = state
  const title = t('查回表内事实核对结果', 'Look up a record review')
  if (result) return <Receipt data={result} zh={zh} />
  if (pending || !scope.id) return <ReviewLookup state={state} zh={zh} title={title} />
  if (problem === 'changed') return <ReviewNotice problem={problem} zh={zh} />
  const view = query.data
  if (query.isError || (view && view.sheet !== sheet))
    return (
      <p role="alert">
        {t(
          '无法核对本表，请返回待办检查权限和修订。',
          'Reopen the assigned case to verify access and revision.',
        )}
      </p>
    )
  if (!view) return <p role="status">{t('正在读取原表…', 'Loading original rows…')}</p>
  const { source, rules, headers, last } = view
  const mapping = view.mapping?.sheet === sheet ? view.mapping : null
  const kind = selected || mapping?.kind || Object.keys(rules)[0]
  const rule = rules[kind]
  if (!rule)
    return <p role="alert">{t('请先核对适用的发布规则。', 'Check the published record rules.')}</p>
  const roles = [...Object.keys(rule.roles), 'value', 'unit', 'number']
  function preview(form: FormData) {
    if (!scope.revision) return
    const columns = Object.fromEntries(
      roles.flatMap((k) => {
        const v = form.get(k)
        return typeof v === 'string' && v !== '' ? [[k, Number(v)]] : []
      }),
    )
    const request: Proposal = {
      revision: scope.revision,
      kind,
      sheet,
      columns,
      reason: String(form.get('reason')).trim(),
      operation: randomUUID(),
    }
    void state.preview(request)
  }
  return (
    <section className="min-w-0 space-y-3 wrap-anywhere">
      <h3 className="font-medium">
        {source.name} · v{source.version}
      </h3>
      <p>
        {source.channel} · {source.document} · {source.evidence}
      </p>
      <p>
        {Object.entries(view.terms)
          .map(([k, v]) => identityField(k, zh) + ' ' + v)
          .join(' · ')}
      </p>
      <details className="text-sm">
        <summary className="min-h-9 cursor-pointer">
          {t('原件与规则依据', 'File and rule evidence')}
        </summary>
        <p>
          {source.material} · SHA-256 {source.digest}
        </p>
        <p>
          knowbase.member · {view.policy} · SHA-256 {view.digest}
        </p>
        <p>
          {t('原持有', 'Holdings')} {source.references} · {t('原阅读记录', 'Reads')} {source.reads}
        </p>
      </details>
      {last && (
        <details>
          <summary className="min-h-10 cursor-pointer">{t('上次待核原因', 'Last review')}</summary>
          <p>{view.mapping?.reason}</p>
          <Receipt data={last} zh={zh} />
        </details>
      )}
      <ReviewNotice problem={problem} zh={zh} />
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!check) preview(new FormData(event.currentTarget))
        }}
      >
        <fieldset disabled={busy || !!check} className="min-w-0 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              {t('原工作表', 'Original sheet')}
              <select
                className={field}
                value={sheet}
                onChange={(e) => {
                  setKind('')
                  setSheet(Number(e.target.value))
                }}
              >
                {view.sheets.map((v, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {v || 'CSV'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('事实类型', 'Record type')}
              <select className={field} value={kind} onChange={(e) => setKind(e.target.value)}>
                {Object.entries(rules).map(([k, r]) => (
                  <option key={k} value={k}>
                    {r.label} · {k}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>{rule.description}</p>
          <p className="text-sm">
            {t(
              '按原始表头逐项选列。缺项留空，先查看差异。只登记所选工作表。',
              'Match each field to an original column. Leave absent fields blank to review gaps. Only this sheet will be recorded.',
            )}
          </p>
          <div key={kind} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {roles.map((k) => (
              <label key={k} className="min-w-0 text-sm">
                {(zh && rule.roles[k]) || identityField(k, zh)}
                {k === 'number' && t('（多笔同项时必填）', ' (required for repeated entries)')}
                <select
                  className={field}
                  name={k}
                  defaultValue={mapping?.kind === kind ? (mapping.columns[k] ?? '') : ''}
                >
                  <option value="">{t('未对应', 'Not mapped')}</option>
                  {headers.map((v, i) => (
                    <option key={i} value={i}>
                      {i + 1} · {v || t('无表头', 'Unnamed')}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <label className="block">
            {t('核对依据与理由', 'Evidence and reason')}
            <textarea className={field} name="reason" required maxLength={500} />
          </label>
          {!check && <button className={btn}>{t('逐行预览差异', 'Compare records')}</button>}
        </fieldset>
      </form>
      {check && (
        <div className="space-y-3 rounded-md border p-3">
          <h4 className="font-medium">{t('全表比对结果', 'Whole table comparison')}</h4>
          <Summary data={check.assessment} zh={zh} />
          <p className="text-sm">
            {clear(check.assessment)
              ? t(
                  '按本版原行登记。旧记载和旧引用保持不变。',
                  'Record this version and preserve prior evidence and citations.',
                )
              : t(
                  '有缺项或冲突，只记录待核原因，整表暂不登记事实。',
                  'Resolve gaps or conflicts before publishing records. This saves the review only.',
                )}
          </p>
          <Rows data={check.assessment} zh={zh} />
          {check.assessment.total > 20 && (
            <div className="flex flex-wrap gap-2">
              {[-20, 20].map((n) => (
                <button
                  key={n}
                  className={btn}
                  disabled={
                    busy ||
                    check.assessment.offset + n < 0 ||
                    check.assessment.offset + n >= check.assessment.total
                  }
                  onClick={() => void state.preview(check.request, check.assessment.offset + n)}
                >
                  {n < 0 ? t('前一页', 'Previous') : t('后一页', 'Next')}
                </button>
              ))}
            </div>
          )}
          <p className="text-sm">
            {t('操作号', 'Receipt')} {check.request.operation}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={btn} disabled={busy} onClick={state.edit}>
              {t('调整对应列', 'Edit columns')}
            </button>
            <button
              className={btn + ' bg-primary text-primary-foreground'}
              disabled={busy}
              onClick={() => void state.confirm()}
            >
              {clear(check.assessment)
                ? t('确认登记本表事实', 'Confirm records')
                : t('保留待核', 'Keep pending')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
