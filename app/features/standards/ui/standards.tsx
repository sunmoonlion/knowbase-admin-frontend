'use client'

import { useState } from 'react'
import { comparison, fields, rules } from '@/contracts/standards'
import { denied, type Session, useStandard } from '../api/standards'
import { Entry, Evidence, issues } from './field-view'
import { Batches } from './batches'
import { MappingEditor } from './mapping-editor'

type Page = {
  session: Session
  tab: 'fields' | 'rules' | 'releases'
  row: string | null
  query: string
}
const section = 'space-y-4 text-sm wrap-anywhere'
function pageLink(query: string, offset: number, tab = 'fields') {
  const params = new URLSearchParams(query)
  if (offset > 0) params.set('offset', String(offset))
  else params.delete('offset')
  if (tab !== 'fields') params.set('tab', tab)
  return '?' + params.toString()
}
function State({
  session: { zh },
  error,
  retry,
}: {
  session: Session
  error: Error | null
  retry: () => void
}) {
  if (!error) return <p role="status">{zh ? '正在核对…' : 'Checking…'}</p>
  return (
    <p role="alert">
      {denied(error)
        ? zh
          ? '此记录或岗位已不可用。'
          : 'This record or role is no longer available.'
        : zh
          ? '暂时无法取得，请核对条件或重查。'
          : 'Unable to load. Check the filters or retry.'}
      <button className="secondary-button" onClick={retry}>
        {zh ? '重查' : 'Retry'}
      </button>
    </p>
  )
}
function Pager({ query, more, session: { zh }, tab }: Omit<Page, 'row'> & { more: boolean }) {
  const offset = Number(new URLSearchParams(query).get('offset') ?? 0)
  return (
    <nav className="reference-actions">
      {offset > 0 && (
        <a className="secondary-button" href={pageLink(query, offset - 20, tab)}>
          {zh ? '上一页' : 'Previous'}
        </a>
      )}
      {more && (
        <a className="secondary-button" href={pageLink(query, offset + 20, tab)}>
          {zh ? '下一页' : 'Next'}
        </a>
      )}
    </nav>
  )
}
function Fields(props: Page) {
  const { session, query } = props
  const { zh } = session
  const p = new URLSearchParams(query)
  const result = useStandard(session.actor, 'fields?' + query, fields)
  const advanced = ['meaning', 'material', 'version', 'edition', 'period', 'scope'].filter((k) =>
    p.has(k),
  )
  const field = (name: string, label: string, type = 'text') => (
    <label className="schema-field min-w-0">
      {label}
      <input
        name={name}
        type={type}
        min={type === 'number' ? 1 : undefined}
        defaultValue={p.get(name) ?? ''}
      />
    </label>
  )
  return (
    <div className={section}>
      <form className="reference-card" method="get">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {field('name', zh ? '资料名' : 'Document name')}
          {field('label', zh ? '原始字段名' : 'Source label')}
          <label className="schema-field">
            {zh ? '状态' : 'Status'}
            <select name="status" defaultValue={p.get('status') ?? 'pending'}>
              <option value="pending">{zh ? '待核' : 'Pending'}</option>
              <option value="mapped">{zh ? '已有标准值' : 'Mapped'}</option>
              <option value="all">{zh ? '全部' : 'All'}</option>
            </select>
          </label>
          <label className="schema-field">
            {zh ? '缺失原因' : 'Reason'}
            <select name="issue" defaultValue={p.get('issue') ?? ''}>
              <option value="">{zh ? '不限' : 'Any'}</option>
              {Object.entries(issues).map(([value, pair]) => (
                <option value={value} key={value}>
                  {pair[zh ? 0 : 1]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <details open={advanced.length > 0}>
          <summary>
            {zh ? '高级条件' : 'Advanced filters'} {advanced.map((k) => p.get(k)).join(' · ')}
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field('material', zh ? '资料号' : 'Document ID')}
            {session.maintainer &&
              field('meaning', zh ? '含义、角色或维度修订号' : 'Term, role or dimension version')}
            {field('version', zh ? '资料版（需资料号）' : 'Version (requires ID)', 'number')}
            {field(
              'edition',
              zh ? '表格版（需资料版）' : 'Table edition (requires version)',
              'number',
            )}
            {field('period', zh ? '期末日' : 'Period end', 'date')}
            <label className="schema-field">
              {zh ? '口径' : 'Scope'}
              <select name="scope" defaultValue={p.get('scope') ?? ''}>
                <option value="">{zh ? '不限' : 'Any'}</option>
                <option value="consolidated">{zh ? '合并' : 'Consolidated'}</option>
                <option value="parent">{zh ? '母公司' : 'Parent'}</option>
              </select>
            </label>
          </div>
        </details>
        <div className="reference-actions">
          <button type="submit" className="primary-button">
            {zh ? '查询' : 'Filter'}
          </button>
          <a href="?">{zh ? '清空条件' : 'Reset'}</a>
        </div>
      </form>
      {result.error || !result.data ? (
        <State session={session} error={result.error} retry={() => void result.refetch()} />
      ) : (
        <>
          {!result.data.rows.length && (
            <p className="crud-empty">
              {zh
                ? '当前范围没有匹配的公开字段。'
                : 'No accessible public fields match these filters.'}
            </p>
          )}
          <div className="grid gap-3 xl:grid-cols-2">
            {result.data.rows.map((row) => (
              <Entry
                key={row.raw.id}
                row={row}
                link={pageLink(query, Number(p.get('offset') ?? 0)) + '&row=' + row.raw.id}
                zh={zh}
              />
            ))}
          </div>
          <Pager {...props} more={result.data.more} />
        </>
      )}
    </div>
  )
}

function RuleList(props: Page) {
  const {
    session: { actor, zh },
    session,
    query,
  } = props
  const [search, setSearch] = useState('')
  const { data, error, refetch } = useStandard(actor, 'rules?' + query, rules)
  if (!data || error) return <State session={session} error={error} retry={() => void refetch()} />
  return (
    <section className="reference-card">
      <h2>{zh ? '映射草稿' : 'Mapping drafts'}</h2>
      {!data.drafts.length && (
        <p>
          {zh
            ? '尚无可查草稿。从原字段核对依据后起草。'
            : 'Review a source field to begin drafting.'}
        </p>
      )}
      {data.drafts.map((d) => (
        <a
          key={d.draft}
          className="hover:bg-muted block rounded-lg border p-3"
          href={
            pageLink(query, Number(new URLSearchParams(query).get('offset') ?? 0), 'rules') +
            '&row=' +
            d.row
          }
        >
          {d.rule.inputs.map((i) => i.label).join(' · ')} → {d.rule.target} ·{' '}
          {zh ? '草稿版' : 'Draft'} {d.version}
        </a>
      ))}
      <Pager {...props} more={data.more} />
      <h2>
        {zh ? '现行规则' : 'Active rules'} · {data.base}
      </h2>
      <label className="schema-field block">
        {zh ? '查原名或科目' : 'Find a label or account'}
        <input value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      {Object.entries(data.active).map(([title, items]) => {
        const rows = Object.entries(items).filter(([label, account]) =>
          [label, account.name, account.code].some((s) => s.includes(search.trim())),
        )
        return !rows.length ? null : (
          <details key={title} open={!!search.trim()}>
            <summary>
              {title} · {rows.length}
            </summary>
            {rows.map(([key, value]) => (
              <p key={key} className="border-b py-2">
                {key} → {value.name} · {value.code} · {value.unit} ·{' '}
                {zh ? '科目版' : 'Account version'} {value.revision}
              </p>
            ))}
          </details>
        )
      })}
    </section>
  )
}

function Selected({ session, row }: { session: Session; row: string }) {
  const { data, error, refetch } = useStandard(session.actor, 'fields/' + row, comparison)
  if (!data || error || data.field.raw.id !== row)
    return <State session={session} error={error} retry={() => void refetch()} />
  return session.maintainer ? (
    <MappingEditor session={session} data={data} key={session.actor + row} />
  ) : (
    <Evidence data={data} zh={session.zh} />
  )
}

export function Standards(props: Page) {
  const {
    session: { zh, maintainer },
    row,
    tab,
    query,
  } = props
  return (
    <main className={section}>
      <div className="admin-page-heading">
        <h1 className="text-2xl font-semibold">{zh ? '标准化管理' : 'Standardization'}</h1>
        <p className="text-muted-foreground">
          {zh
            ? '按资料版和表格版核对公开字段。单位或口径不明时保留原样。'
            : 'Verify public source rows by edition. Unverified values remain unconverted.'}
        </p>
      </div>
      <nav
        className="reference-actions"
        aria-label={zh ? '标准化栏目' : 'Standardization sections'}
      >
        {row ? (
          <a
            className="secondary-button"
            href={pageLink(query, Number(new URLSearchParams(query).get('offset') ?? 0), tab)}
          >
            {zh ? '返回原列表' : 'Return to list'}
          </a>
        ) : (
          <>
            <a
              href="?"
              aria-current={tab === 'fields' ? 'page' : undefined}
              className={tab === 'fields' ? 'primary-button' : 'secondary-button'}
            >
              {zh ? '待核字段' : 'Field review'}
            </a>
            {maintainer && (
              <>
                <a
                  href="?tab=rules"
                  aria-current={tab === 'rules' ? 'page' : undefined}
                  className={tab === 'rules' ? 'primary-button' : 'secondary-button'}
                >
                  {zh ? '映射规则' : 'Mapping rules'}
                </a>
                <a
                  href="?tab=releases"
                  aria-current={tab === 'releases' ? 'page' : undefined}
                  className={tab === 'releases' ? 'primary-button' : 'secondary-button'}
                >
                  {zh ? '重算记录' : 'Recalculations'}
                </a>
              </>
            )}
          </>
        )}
      </nav>
      {row ? (
        <Selected session={props.session} row={row} />
      ) : tab === 'releases' && maintainer ? (
        <Batches query={query} session={props.session} />
      ) : tab === 'fields' ? (
        <Fields {...props} />
      ) : (
        <RuleList {...props} />
      )}
    </main>
  )
}
