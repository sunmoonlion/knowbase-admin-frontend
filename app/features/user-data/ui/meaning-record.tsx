import type { JSX } from 'react'
import { useTranslations } from 'next-intl'
import type { Desk, Document, Impact, Receipt, Summary } from '@/contracts/meaning-work'
import { reference, topics } from './meaning-edit'

export function FieldUses({ use }: { use: Impact['usage'] }): JSX.Element | null {
  const t = useTranslations('work')
  if (!use) return null
  return (
    <div className="space-y-1">
      <p>
        {t('fieldUses', {
          drafts: use.drafts,
          facts: use.facts,
          pending: use.pending,
          sent: use.sent,
        })}
      </p>
      <a href={'standards?status=all&meaning=' + use.version} className="block py-2 underline">
        {t('inspectFields')}
      </a>
    </div>
  )
}

export type Lookup = (id: string) => void

function Explanation({ value, data }: { value: Document; data?: Desk }): JSX.Element {
  const t = useTranslations('work')
  function ref(id: string): string {
    const pinned = data?.options.find((v) => v.version === id)
    return pinned ? reference(pinned) : id
  }
  return (
    <div className="space-y-2">
      <p>
        {t(value.kind)} · {value.since ?? t('open')} — {value.until ?? t('open')}
      </p>
      <p>
        {t('classify')} · {value.classification.revision} · {t('industry')}{' '}
        {value.classification.industry ?? t('all')}
      </p>
      <p>
        {t('services')} ·{' '}
        {[...value.classification.service_industries, ...value.classification.specialties].join(
          ' · ',
        ) || t('all')}
      </p>
      {value.aliases.map((v, i) => (
        <p key={i}>
          {t('aliases')} · {v.name} · {v.language} · {v.context} · {v.industry ?? t('all')}
        </p>
      ))}
      {value.kind === 'dimension' && (
        <>
          <p>
            {t('domain')} · {value.domain} · {t(value.comparison)} ·{' '}
            {t(value.identity ? 'identity' : 'notIdentity')}
          </p>
          <p>{value.values.join(' · ')}</p>
        </>
      )}
      {value.kind === 'term' && (
        <>
          {value.roles.map((r) => (
            <p key={r}>
              {t('role')} · {ref(r)}
            </p>
          ))}
          {value.dimensions.map((a) => (
            <p key={a.version}>
              {ref(a.version)} · {t(a.need)} {a.when && ref(a.when.axis) + ' = ' + a.when.value}
            </p>
          ))}
          {!value.dimensions.length && <p>{t('unspecified')}</p>}
        </>
      )}
      {value.kind === 'mapping' && (
        <>
          <p>
            {ref(value.start)} → {ref(value.target)}
          </p>
          <p>
            {t(value.relation)} {value.conversion}
          </p>
          {value.conditions.map((c) => (
            <p key={c.axis}>
              {ref(c.axis)} = {c.value}
            </p>
          ))}
        </>
      )}
    </div>
  )
}

export function Difference({
  before,
  after,
  data,
}: {
  before?: Document
  after: Document
  data?: Desk
}): JSX.Element {
  const t = useTranslations('work')
  const grid = before ? 'grid gap-3 lg:grid-cols-2' : ''
  return (
    <div className="space-y-2">
      {topics.map((k) => (
        <details
          key={k}
          className="rounded border px-3 py-2"
          open={k === 'name' || k === 'description' || (!!before && before[k] !== after[k])}
        >
          <summary className="cursor-pointer py-1 font-medium">
            {t(k)} {before && before[k] !== after[k] && t('edited')}
          </summary>
          <div className={grid}>
            {before && (
              <p>
                {t('before')} · {before[k]}
              </p>
            )}
            <p>
              {before && t('after') + ' · '}
              {after[k]}
            </p>
          </div>
        </details>
      ))}
      <div className={grid}>
        {before && (
          <div>
            <p className="font-semibold">{t('before')}</p>
            <Explanation value={before} data={data} />
          </div>
        )}
        <div>
          {before && <p className="font-semibold">{t('after')}</p>}
          <Explanation value={after} data={data} />
        </div>
      </div>
    </div>
  )
}

export function List({ items, lookup }: { items: Summary[]; lookup: Lookup }): JSX.Element {
  const t = useTranslations('work')
  return (
    <ul className="grid gap-2 lg:grid-cols-2">
      {items.map((row) => (
        <li key={row.operation} className="min-w-0 rounded border p-2">
          <p>
            {t(row.kind)} · {t('state.' + row.action)} · {row.name}
          </p>
          <p>
            {row.code} · {t('revision')} {row.revision} · {row.created_at}
          </p>
          <button
            type="button"
            onClick={() => lookup(row.operation)}
            className="py-2 text-start underline"
          >
            {t('read')} · {row.operation}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function Evidence({ value, lookup }: { value: Impact; lookup?: Lookup }): JSX.Element {
  const t = useTranslations('work')
  return (
    <section className="space-y-3 rounded border p-3">
      <h4>
        {t('impact')} · {value.sequence}
      </h4>
      {value.current && (
        <p>
          {t('published')} · {value.current}
        </p>
      )}
      {value.checked && (
        <p>
          {t('verified')} · {value.checked}
        </p>
      )}
      {(['similar', 'dependencies', 'affected'] as const).map((k) => (
        <div key={k}>
          <p className="font-medium">
            {t(k)} · {value[k].length}
          </p>
          {lookup ? (
            <List items={value[k]} lookup={lookup} />
          ) : (
            value[k].map((r) => (
              <p key={r.operation}>
                {reference(r)} · {t('state.' + r.action)}
              </p>
            ))
          )}
        </div>
      ))}
      <p>
        {t('refs')} · {value.references.length}
      </p>
      {value.references.map((r) => (
        <p key={r}>{r}</p>
      ))}
      <FieldUses use={value.usage} />
      <p>{t('unknownImpact')}</p>
      {value.issues.map((i) => (
        <p role="alert" key={i}>
          {t('issue.' + i)}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer py-2">{t('proof')}</summary>
        <p>SHA-256 · {value.digest}</p>
        {value.clearance && (
          <p>
            {t('verified')} · {value.clearance}
          </p>
        )}
      </details>
    </section>
  )
}

export function RecordView({ item, lookup }: { item: Receipt; lookup: Lookup }): JSX.Element {
  const t = useTranslations('work')
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="font-semibold">
        {t('receipt')} · {item.operation}
      </h3>
      <p>
        {item.name} · {t('state.' + item.action)} · {t('revision')} {item.revision}
      </p>
      {item.reason && (
        <p>
          {t('reason')} · {item.reason}
        </p>
      )}
      {item.sequence !== null && (
        <p>
          {t('sequence')} {item.sequence} · SHA-256 {item.manifest}
        </p>
      )}
      <details>
        <summary className="cursor-pointer py-2">{t('atDecision')}</summary>
        <p>
          {t('actor')} · {item.actor} · {item.created_at}
        </p>
        <p>
          {t('source')} · {item.code} · {item.batch}
        </p>
        <p>
          {t('id')} · {item.term} · {item.version}
        </p>
        <p>SHA-256 · {item.digest}</p>
        <Difference after={item.document} />
        <Evidence value={item.impact} lookup={lookup} />
      </details>
    </section>
  )
}
