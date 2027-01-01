import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import type { CatalogNode, Edit, Preview } from '@/contracts/classification'
import { useReferences } from '../api/classification'
import { create, type Directory } from '../model/classification'

export function Impact({
  impact,
  dimension = false,
}: {
  impact: Preview['impact']
  dimension?: boolean
}) {
  const t = useTranslations('classification')
  return (
    <>
      {!dimension && impact.assigned !== undefined && <p>{t('branchScope')}</p>}
      {(['research', 'assigned', 'methods', 'requests'] as const).map(
        (k) =>
          impact[k] !== undefined && (
            <p key={k}>
              {t(dimension && k === 'assigned' ? 'affected' : k)} · {impact[k]}
            </p>
          ),
      )}
    </>
  )
}

type Snapshot = { actor: string; revision: number }
function References({ actor, revision, code }: Snapshot & { code: string }) {
  const t = useTranslations('classification')
  const query = useReferences(actor, revision, code)
  if (query.isPending || query.isFetching) return <p>{t('loading')}</p>
  if (query.isError) return <p role="alert">{t('readFailed')}</p>
  return (
    <>
      <Impact impact={query.data.impact} />
      <nav aria-label={t('nodeHistory')} className="reference-actions">
        {t('nodeHistory')}
        {query.data.history.map((n) => (
          <a
            className="secondary-button"
            key={n}
            href={'?revision=' + n + '&node=' + encodeURIComponent(code)}
          >
            {t('nodeRevision', { n })}
          </a>
        ))}
      </nav>
    </>
  )
}

export function Detail({ node, dir }: { node: CatalogNode; dir: Directory }) {
  const t = useTranslations('classification')
  return (
    <div className="space-y-1">
      <p className="font-medium">
        {t(node.kind)} · {dir.path(node)} · {node.code} · {t(node.active ? 'active' : 'stopped')}
      </p>
      <p>{node.meaning}</p>
      <p>
        {t('boundary')} · {node.boundary}
      </p>
      {node.kind === 'industry' &&
        (node.mappings.length === 0 ? (
          <p>{t('noMapping')}</p>
        ) : (
          node.mappings.map((m, i) => (
            <p key={i} className="text-muted-foreground">
              {[m.provider, m.catalog, m.revision, m.name, m.external_code, t(m.scope), m.basis]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ))
        ))}
    </div>
  )
}

export function Browse({
  dir,
  actor,
  revision,
  initialCode,
  edit,
}: Snapshot & { dir: Directory; initialCode?: string; edit?: (value: Edit) => void }) {
  const t = useTranslations('classification')
  const initial = initialCode && dir.byCode.get(initialCode)
  const [industry, scope] = useState(
    initial && initial.kind === 'specialty' ? initial.industry : '',
  )
  const [term, search] = useState('')
  const [code, select] = useState(initialCode)
  const [open, expand] = useState(() => {
    const result = new Set<string>()
    let parent = initial && initial.parent
    while (parent && !result.has(parent)) {
      result.add(parent)
      parent = dir.byCode.get(parent)?.parent
    }
    return result
  })
  const last = useRef<HTMLButtonElement | null>(null)
  const detail = useRef<HTMLDivElement>(null)
  const node = code ? dir.byCode.get(code) : undefined
  useEffect(() => {
    if (node) detail.current?.focus()
    else last.current?.focus()
  }, [node])
  const industries = dir.nodes.filter((n) => n.kind === 'industry')
  const list = industry
    ? dir.nodes.filter((n) => n.kind === 'specialty' && n.industry === industry)
    : industries
  const children = new Map<string | null, CatalogNode[]>()
  for (const n of list) {
    const siblings = children.get(n.parent) ?? []
    siblings.push(n)
    children.set(n.parent, siblings)
  }
  const needle = term.trim().toLowerCase()
  const matches = needle
    ? list.filter((n) =>
        [
          n.code,
          dir.path(n),
          n.meaning,
          n.boundary,
          ...(n.kind === 'industry'
            ? n.mappings.flatMap((m) => [m.name, m.provider, m.external_code ?? ''])
            : []),
        ].some((s) => s.toLowerCase().includes(needle)),
      )
    : children.get(null)
  function branch(rows: CatalogNode[]): React.ReactNode {
    return (
      <ul>
        {rows.map((n) => {
          const subs = !needle && children.get(n.code)
          const path = dir.path(n)
          const shown = open.has(n.code)
          return (
            <li key={n.code}>
              <div className="flex items-center">
                {subs && (
                  <button
                    type="button"
                    className="secondary-button min-h-11"
                    aria-expanded={shown}
                    aria-label={t(shown ? 'collapseNode' : 'expandNode', { name: path })}
                    onClick={() => {
                      const next = new Set(open)
                      if (shown) next.delete(n.code)
                      else next.add(n.code)
                      expand(next)
                    }}
                  >
                    {shown ? '−' : '+'}
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={n === node}
                  aria-label={path + (n.active ? '' : ' · ' + t('stopped'))}
                  className="aria-pressed:bg-accent min-h-11 min-w-0 flex-1 rounded px-3 text-left"
                  ref={(button) => {
                    if (button && n === node) last.current = button
                  }}
                  onClick={() => select(n.code)}
                >
                  {needle ? path : n.label} {!n.active && t('stopped')}
                </button>
              </div>
              {subs && shown && <div className="ml-2 border-l pl-1">{branch(subs)}</div>}
            </li>
          )
        })}
      </ul>
    )
  }
  const selected = dir.byCode.get(industry)
  const canEdit =
    node?.kind === 'industry' ? dir.global?.edit : node && dir.right(node.industry)?.edit
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <div className={node ? 'hidden lg:block' : ''}>
        <label className="schema-field block">
          {t('chooseBranch')}
          <select
            value={industry}
            onChange={(e) => {
              last.current = null
              scope(e.target.value)
              search('')
              select(undefined)
            }}
          >
            <option value="">{t('allIndustries')}</option>
            {industries.map((n) => (
              <option value={n.code} key={n.code}>
                {dir.path(n)}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field my-2 block">
          {t('search')}
          <input
            type="search"
            value={term}
            onChange={(e) => {
              last.current = null
              search(e.target.value)
              select(undefined)
            }}
          />
        </label>
        <div className="max-h-80 overflow-y-auto rounded border p-1">
          {matches?.length ? branch(matches) : <p>{t('none')}</p>}
        </div>
        {edit && selected?.active && dir.right(industry)?.edit && (
          <button
            type="button"
            className="secondary-button my-2"
            onClick={() => edit(create(industry))}
          >
            {t('newSpecialty')}
          </button>
        )}
      </div>
      {node ? (
        <div className="min-w-0 space-y-3 rounded border p-3" tabIndex={-1} ref={detail}>
          <button className="secondary-button" type="button" onClick={() => select(undefined)}>
            {t('returnBranch')}
          </button>
          <Detail node={node} dir={dir} />
          <p>{t('siblingOrder', { n: (children.get(node.parent)?.indexOf(node) ?? -1) + 1 })}</p>
          <References actor={actor} code={node.code} revision={revision} />
          {edit && (
            <div className="reference-actions">
              {canEdit && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => edit({ node, version: 0, place_before: null })}
                >
                  {t(node.kind === 'industry' ? 'editIndustry' : 'editSpecialty')}
                </button>
              )}
              {node.active && canEdit && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() =>
                    edit(create(node.kind === 'industry' ? undefined : node.industry, node.code))
                  }
                >
                  {t('child')}
                </button>
              )}
              {node.active && node.kind === 'industry' && dir.right(node.code)?.edit && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => edit(create(node.code))}
                >
                  {t('newSpecialty')}
                </button>
              )}
            </div>
          )}
        </div>
      ) : code ? (
        <p role="alert">{t('noNode')}</p>
      ) : (
        <p className="hidden lg:block">{t('pick')}</p>
      )}
    </div>
  )
}
