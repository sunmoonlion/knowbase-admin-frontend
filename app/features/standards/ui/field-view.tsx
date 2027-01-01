import type {
  Citation,
  Definition,
  Comparison,
  Observation,
  SourceField,
} from '@/contracts/standards'

export const issues: Record<string, [string, string]> = {
  unmapped: ['没有获准的对应规则', 'No approved mapping'],
  unit: ['单位依据不足', 'Unverified units'],
  source: ['缺原值或输入行', 'Missing source'],
  scope: ['口径不符', 'Scope mismatch'],
  currency: ['币种不符', 'Currency mismatch'],
  period: ['期间不符', 'Period mismatch'],
  position: ['缺少原文位置', 'Source position missing'],
  range: ['超出数值范围', 'Value out of range'],
  meaning: ['业务含义待重核', 'Definition needs review'],
  ambiguous: ['多行冲突', 'Conflicting rows'],
}
const units: Record<string, [string, string]> = {
  row: ['本行', 'On the row'],
  statement_page: ['报表本页', 'On the statement page'],
  above_title: ['标题上方', 'Above the title'],
  declared_elsewhere: ['其他位置', 'Elsewhere'],
  missing: ['缺少说明', 'Not stated'],
  conflict: ['多处冲突', 'Conflicting evidence'],
}
const spans: Record<string, string> = {
  year: '全年',
  half: '半年',
  quarter: '季度',
  instant: '时点',
  ytd: '年初至今',
}
export function reason(code: string | null, zh: boolean) {
  return code ? (issues[code]?.[zh ? 0 : 1] ?? code) : zh ? '未提供' : 'Not supplied'
}
function place(raw: Observation, zh: boolean) {
  if (raw.sheet && raw.cell) return raw.sheet + ' · ' + raw.cell
  if (!raw.page) return zh ? '未记录页码' : 'Page not recorded'
  return zh
    ? '第 ' + raw.page + ' 页 · 第 ' + (raw.row_no ?? '—') + ' 行'
    : 'Page ' + raw.page + ' · line ' + (raw.row_no ?? '—')
}
function amount(raw: Observation) {
  return raw.value === null ? '—' : raw.value + ' ' + (raw.unit ?? '—') + ' ' + raw.currency
}
export function Entry({ row, zh, link }: { row: SourceField; zh: boolean; link: string }) {
  const { raw } = row
  return (
    <a
      href={link}
      className="hover:bg-muted block space-y-1 rounded-lg border p-4 text-sm focus-visible:ring-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <strong>{raw.label}</strong>
        <span className="bg-muted rounded px-2 py-1 text-xs">
          {row.results.length ? (zh ? '已有标准值' : 'Mapped') : reason(raw.mapping_issue, zh)}
        </span>
      </div>
      <p>
        {row.name} · {zh ? '资料版' : 'Version'} {row.version} · {zh ? '表格版' : 'Table'}{' '}
        {row.edition}
      </p>
      <p className="text-muted-foreground">
        {raw.period_end} · {raw.statement_label} · {place(raw, zh)}
      </p>
      <p className="tabular-nums">
        {amount(raw)}{' '}
        {row.results.map((r) => (
          <span key={r.id}>
            {' '}
            → {r.label} {r.value} {r.unit} {r.currency}
          </span>
        ))}
      </p>
    </a>
  )
}

export function Binding({
  pin,
  option,
  zh,
  link = true,
}: {
  pin: Citation
  option?: Definition
  zh: boolean
  link?: boolean
}) {
  const fields = { currency: '币种', duration: '期间', unit: '单位', consolidation: '合并范围' }
  return (
    <div className="space-y-1 wrap-anywhere">
      {option && (
        <>
          <p className="font-medium">
            {option.name} · {option.code} ·{' '}
            {zh ? '第 ' + option.revision + ' 版' : 'Revision ' + option.revision}
          </p>
          <p>{option.description}</p>
          <p>
            {zh ? '适用' : 'Applies'} · {option.applies} · {option.since ?? '…'} —{' '}
            {option.until ?? '…'}
          </p>
          <p>
            {zh ? '排除' : 'Excludes'} · {option.excludes}
          </p>
        </>
      )}
      <p>
        {zh ? '报告主体角色' : 'Reporting role'} · {option?.role ?? pin.role}
      </p>
      {pin.dimensions.map((a, i) => (
        <p key={a.axis}>
          {option?.axes[i] ?? a.axis} · {zh ? fields[a.field] : a.field} = {a.value}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer py-2">
          {zh ? '含义修订与依据' : 'Definition evidence'}
        </summary>
        <p>{pin.version}</p>
        <p>SHA-256 · {pin.digest}</p>
        {option && (
          <p>
            {pin.role} {pin.dimensions.map((a) => a.axis).join(' · ')}
          </p>
        )}
      </details>
      {link ? (
        <a
          href={'vocabulary?view=definitions&operation=' + pin.publication}
          className="block py-2 underline"
        >
          {zh ? '查含义发布号' : 'Open definition release'} · {pin.publication}
        </a>
      ) : (
        <p>{pin.publication}</p>
      )}
    </div>
  )
}

export function Evidence({
  data,
  zh,
  maintainer = false,
}: {
  data: Comparison
  zh: boolean
  maintainer?: boolean
}) {
  const { raw, results } = data.field
  const scope =
    raw.consolidation === 'consolidated'
      ? zh
        ? '合并'
        : 'Consolidated'
      : raw.consolidation === 'parent'
        ? zh
          ? '母公司'
          : 'Parent'
        : '—'
  return (
    <section className="reference-card">
      <h2>{data.field.name}</h2>
      <p>
        {data.subject ?? '—'} · {data.document ?? '—'} · {zh ? '披露日' : 'Disclosed'}{' '}
        {data.disclosed ?? '—'}
      </p>
      <p>
        {zh ? '资料版' : 'Version'} {data.field.version} · {zh ? '表格版' : 'Table'}{' '}
        {data.field.edition} · {scope} · {raw.period_end ?? '—'} ·{' '}
        {raw.duration ? (zh ? (spans[raw.duration] ?? raw.duration) : raw.duration) : '—'}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="bg-muted/50 space-y-2 rounded-lg p-4">
          <h3 className="font-semibold">
            {zh ? '原样行' : 'Original row'} {raw.number}
          </h3>
          <p>
            {raw.statement_label} · {place(raw, zh)}
          </p>
          <strong>{raw.label}</strong>
          <p className="text-lg tabular-nums">{amount(raw)}</p>
          <p>
            {zh ? '单位依据' : 'Unit evidence'} ·{' '}
            {units[raw.unit_source ?? '']?.[zh ? 0 : 1] ?? '—'}
          </p>
          {raw.label_parts.map(([p, n, text]) => (
            <p key={p + '-' + n}>
              {p} / {n} · {text}
            </p>
          ))}
        </section>
        <section className="space-y-2 rounded-lg border p-4">
          <h3 className="font-semibold">
            {zh ? '标准值与转换' : 'Standard values and conversion'}
          </h3>
          {data.proposal && (
            <p>
              {zh ? '按原名核对' : 'Name match'} · {data.proposal.name} · {data.proposal.code} ·{' '}
              {zh ? '科目版' : 'Account version'} {data.proposal.revision}
            </p>
          )}
          {!results.length && <p>{reason(raw.mapping_issue, zh)}</p>}
          {results.map((r) => (
            <div key={r.id} className="space-y-2">
              <strong>
                {r.label} · {r.code}
              </strong>
              {data.operands
                .filter((o) => r.rows.includes(o.number))
                .map((o) => (
                  <p key={o.id}>
                    {o.number} · {o.label} · {amount(o)} · {place(o, zh)}
                  </p>
                ))}
              <p className="text-lg tabular-nums">
                → {r.value} {r.unit} {r.currency}
              </p>
              <p>
                {zh ? '科目版' : 'Account version'} {r.chart} · {r.rule}
              </p>
              {r.meaning && (
                <>
                  <p>
                    {r.meaning.name} · {r.meaning.revision} ·{' '}
                    {r.meaning.available
                      ? zh
                        ? '可用'
                        : 'Available'
                      : zh
                        ? '仅供查证，待重核'
                        : 'Evidence only, review required'}
                  </p>
                  {r.meaning.pin && <Binding pin={r.meaning.pin} zh={zh} link={maintainer} />}
                </>
              )}
            </div>
          ))}
          {!results.length && <p>{data.field.mapping ?? '—'}</p>}
        </section>
      </div>
      <details>
        <summary>{zh ? '原版与表格凭据' : 'Source and table identifiers'}</summary>
        <p>
          {zh ? '资料号' : 'Document'} · {data.field.material}
        </p>
        <p>
          {zh ? '原版摘要' : 'Source digest'} · {data.original_digest}
        </p>
        <p>
          {data.processor} · {data.field.table_digest}
        </p>
        <p>
          {zh ? '原行号' : 'Row ID'} · {raw.id}
        </p>
      </details>
      <h3 className="font-semibold">
        {zh ? '同主体、同期间与口径的其他来源' : 'Other sources for this entity, period and scope'}
      </h3>
      {!data.other_sources.length && (
        <p className="text-muted-foreground">
          {zh ? '没有可对照的其他来源。' : 'No other accessible source.'}
        </p>
      )}
      {data.other_sources.map((x) => (
        <Entry key={x.raw.id} row={x} zh={zh} link={'?row=' + x.raw.id} />
      ))}
      {data.more && (
        <p>
          {zh
            ? '已列最近十条，可按资料版和原名继续查。'
            : 'Showing the latest ten. Filter by document and label to see more.'}
        </p>
      )}
    </section>
  )
}
