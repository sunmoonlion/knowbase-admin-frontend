'use client'

import { useState, type FormEvent, type JSX } from 'react'
import { useTranslations } from 'next-intl'
import {
  comparisons,
  kinds,
  needs,
  relations,
  type Change,
  type Desk,
  type Document,
  type Kind,
  type Source,
  type Summary,
} from '@/contracts/meaning-work'

export const topics = [
  'name',
  'description',
  'applies',
  'excludes',
  'positive',
  'negative',
  'basis',
] as const

export function reference(r: Summary): string {
  return r.name + ' · ' + r.code + ' / ' + r.revision + ' · ' + r.version
}

function Extras({
  kind,
  initial,
  data,
}: {
  kind: Kind
  initial?: Document
  data: Desk
}): JSX.Element | null {
  const t = useTranslations('work')
  const [rule, setRule] = useState(initial?.kind === 'mapping' ? initial.relation : relations[0])
  const roles = data.options.filter((r) => r.kind === 'role')
  const terms = data.options.filter((r) => r.kind === 'term')
  const axes = data.options.filter((r) => r.kind === 'dimension')
  const choices = axes.flatMap((a) =>
    a.document.kind === 'dimension' && a.document.comparison === 'exact'
      ? a.document.values.map((v) => ({
          key: a.version + ':' + v,
          label: reference(a) + ' · ' + v,
        }))
      : [],
  )
  const [visibility, show] = useState<Record<string, string>>({})
  switch (kind) {
    case 'role':
      return null
    case 'dimension': {
      const entry = initial?.kind === 'dimension' ? initial : undefined
      return (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend>{t('dimension')}</legend>
          <label className="schema-field">
            {t('domain')}
            <input name="domain" maxLength={160} required defaultValue={entry?.domain} />
          </label>
          <label className="schema-field">
            {t('comparison')}
            <select name="comparison" defaultValue={entry?.comparison}>
              {comparisons.map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
          <label className="schema-field">
            {t('values')}
            <textarea name="values" rows={3} defaultValue={entry?.values.join('\n')} />
          </label>
          <label>
            <input type="checkbox" name="identity" defaultChecked={entry?.identity} />{' '}
            {t('identity')}
          </label>
        </fieldset>
      )
    }
    case 'term': {
      const entry = initial?.kind === 'term' ? initial : undefined
      return (
        <fieldset className="space-y-3">
          <legend>{t('roles')}</legend>
          {!roles.length && <p role="status">{t('noRoles')}</p>}
          {roles.map((r) => (
            <label key={r.version} className="block py-2">
              <input
                type="checkbox"
                name="role"
                value={r.version}
                defaultChecked={entry?.roles.includes(r.version)}
              />{' '}
              {reference(r)}
            </label>
          ))}
          <p>{t('axes')}</p>
          {axes.map((a) => {
            const pinned = entry?.dimensions.find((item) => item.version === a.version)
            const value = visibility[a.version] ?? pinned?.need ?? ''
            return (
              <div key={a.version} className="grid gap-2 sm:grid-cols-2">
                <label className="schema-field">
                  {reference(a)}
                  <select
                    name={'axis.' + a.version}
                    value={value}
                    onChange={(event) => show({ ...visibility, [a.version]: event.target.value })}
                  >
                    <option value="">{t('unspecified')}</option>
                    {needs.map((key) => (
                      <option key={key} value={key}>
                        {t(key)}
                      </option>
                    ))}
                  </select>
                </label>
                {value === 'conditional' && (
                  <label className="schema-field">
                    {t('when')}
                    <select
                      required
                      name={'when.' + a.version}
                      defaultValue={pinned?.when ? pinned.when.axis + ':' + pinned.when.value : ''}
                    >
                      <option value="">{t('choose')}</option>
                      {choices
                        .filter((o) => !o.key.startsWith(a.version + ':'))
                        .map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
            )
          })}
        </fieldset>
      )
    }
    case 'mapping': {
      const entry = initial?.kind === 'mapping' ? initial : undefined
      return (
        <fieldset className="space-y-3">
          <legend>{t('direction')}</legend>
          {terms.length < 2 && <p role="status">{t('noTerms')}</p>}
          {(['start', 'target'] as const).map((key) => (
            <label className="schema-field" key={key}>
              {t(key)}
              <select name={key} required defaultValue={entry?.[key]}>
                <option value="">{t('choose')}</option>
                {terms.map((r) => (
                  <option key={r.version} value={r.version}>
                    {reference(r)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="schema-field">
            {t('relation')}
            <select
              name="relation"
              value={rule}
              onChange={(e) => setRule(relations.find((k) => k === e.target.value) ?? relations[0])}
            >
              {relations.map((key) => (
                <option key={key} value={key}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
          {rule === 'conversion' && (
            <label className="schema-field">
              {t('transformation')}
              <input
                required
                name="conversion"
                maxLength={160}
                defaultValue={entry?.conversion ?? ''}
              />
            </label>
          )}
          <p>{t('conditions')}</p>
          {choices.map(({ key, label }) => (
            <label key={key} className="block py-2">
              <input
                type="checkbox"
                name="conditions"
                value={key}
                defaultChecked={entry?.conditions.some((c) => c.axis + ':' + c.value === key)}
              />{' '}
              {label}
            </label>
          ))}
        </fieldset>
      )
    }
  }
}

type Props = { data: Desk; source: Source; mapping: boolean; check: (value: Change) => void }
export function MeaningEdit({ data, source, mapping, check }: Props): JSX.Element {
  const t = useTranslations('work')
  const head = data.current
  const initial = head?.document
  const [kind, select] = useState<Kind>(initial?.kind ?? (mapping ? 'mapping' : 'role'))
  const [labels, update] = useState(initial?.aliases ?? [])
  const [error, fail] = useState(false)
  const industries = data.industries.map((item) => (
    <option key={item.code} value={item.code}>
      {item.label} · {item.code}
    </option>
  ))
  const options = data.options
  const incomplete =
    kind === 'term'
      ? !options.some((r) => r.kind === 'role')
      : kind === 'mapping' && options.filter((r) => r.kind === 'term').length < 2

  function review(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    fail(false)
    const form = new FormData(event.currentTarget)
    function field(key: string): string {
      return String(form.get(key) ?? '').trim()
    }
    function all(key: string): string[] {
      return form.getAll(key).map(String)
    }
    function predicate(key: string): { axis: string; value: string } {
      return { axis: key.slice(0, 36), value: key.slice(37) }
    }
    const base = {
      name: field('name'),
      description: field('description'),
      applies: field('applies'),
      excludes: field('excludes'),
      positive: field('positive'),
      negative: field('negative'),
      basis: field('basis'),
      since: field('since') || null,
      until: field('until') || null,
      aliases: labels,
      classification: {
        revision: data.classification,
        industry: field('industry') || null,
        service_industries: all('services'),
        specialties: all('specialties'),
      },
    }
    let doc: Document
    switch (kind) {
      case 'role':
        doc = { kind, ...base }
        break
      case 'dimension':
        doc = {
          kind,
          ...base,
          domain: field('domain'),
          identity: form.has('identity'),
          values: field('values')
            .split(/\r?\n/)
            .map((v) => v.trim())
            .filter(Boolean),
          comparison: comparisons.find((k) => k === field('comparison')) ?? comparisons[0],
        }
        break
      case 'term': {
        const roles = all('role')
        if (!roles.length) {
          fail(true)
          return
        }
        const dimensions = options.flatMap(({ version }) => {
          const need = needs.find((k) => k === field('axis.' + version))
          return need
            ? [
                {
                  version,
                  need,
                  when: need === 'conditional' ? predicate(field('when.' + version)) : null,
                },
              ]
            : []
        })
        doc = { kind, ...base, roles, dimensions }
        break
      }
      case 'mapping':
        doc = {
          kind,
          ...base,
          start: field('start'),
          target: field('target'),
          relation: relations.find((k) => k === field('relation')) ?? relations[0],
          conditions: all('conditions').map(predicate),
          conversion: field('conversion') || null,
        }
        break
    }
    check({
      batch: source.batch,
      code: source.code,
      action: 'save',
      base: head?.operation ?? null,
      document: doc,
    })
  }

  return (
    <form onSubmit={review} className="min-w-0 space-y-4">
      <h3 className="font-semibold">{t('writing')}</h3>
      {initial || mapping ? (
        <p>{t(kind)}</p>
      ) : (
        <label className="schema-field">
          {t('kind')}
          <select
            value={kind}
            onChange={(event) => select(kinds.find((k) => k === event.target.value) ?? 'role')}
          >
            {kinds
              .filter((k) => k !== 'mapping')
              .map((key) => (
                <option key={key} value={key}>
                  {t(key)}
                </option>
              ))}
          </select>
        </label>
      )}
      <div className="grid gap-3 xl:grid-cols-2">
        {topics.map((key) => (
          <label className="schema-field" key={key}>
            {t(key)}
            {key === 'name' ? (
              <input required maxLength={160} name={key} defaultValue={initial?.name} />
            ) : (
              <textarea
                required
                maxLength={600}
                rows={2}
                name={key}
                defaultValue={initial?.[key]}
              />
            )}
          </label>
        ))}
      </div>
      <p>{t('dates')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['since', 'until'] as const).map((key) => (
          <label key={key} className="schema-field min-w-0">
            {t(key)}
            <input type="date" className="min-w-0" name={key} defaultValue={initial?.[key] ?? ''} />
          </label>
        ))}
      </div>
      <details className="space-y-3">
        <summary className="cursor-pointer py-2">
          {t('classify')} · {data.classification}
        </summary>
        <label className="schema-field">
          {t('industry')}
          <select name="industry" defaultValue={initial?.classification.industry ?? ''}>
            <option value="">{t('all')}</option>
            {industries}
          </select>
        </label>
        <p>{t('services')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.industries.map(({ code, label }) => (
            <label key={code} className="py-2">
              <input
                name="services"
                value={code}
                type="checkbox"
                defaultChecked={initial?.classification.service_industries.includes(code)}
              />{' '}
              {label}
            </label>
          ))}
        </div>
        {data.specialties.map(({ code, label, industry }) => (
          <label key={code} className="block py-2">
            <input
              name="specialties"
              type="checkbox"
              value={code}
              defaultChecked={initial?.classification.specialties.includes(code)}
            />{' '}
            {label} · {industry}
          </label>
        ))}
      </details>
      <fieldset className="space-y-3">
        <legend>{t('aliases')}</legend>
        {labels.map((alias, i) => {
          function change(updated: typeof alias): void {
            update(labels.map((item, index) => (index === i ? updated : item)))
          }
          return (
            <div key={i} className="grid gap-3 sm:grid-cols-2">
              {(['name', 'language', 'context'] as const).map((key) => (
                <label key={key} className="schema-field">
                  {t(key)}
                  <input
                    required
                    maxLength={160}
                    value={alias[key]}
                    onChange={(e) => change({ ...alias, [key]: e.target.value })}
                  />
                </label>
              ))}
              <label className="schema-field">
                {t('industry')}
                <select
                  value={alias.industry ?? ''}
                  onChange={(e) => change({ ...alias, industry: e.target.value || null })}
                >
                  <option value="">{t('all')}</option>
                  {industries}
                </select>
              </label>
              <button
                type="button"
                className="secondary-button"
                onClick={() => update(labels.filter((_, idx) => idx !== i))}
              >
                {t('remove')}
              </button>
            </div>
          )
        })}
        <button
          type="button"
          disabled={labels.length >= 32}
          className="secondary-button"
          onClick={() =>
            update([...labels, { name: '', context: '', industry: null, language: '' }])
          }
        >
          {t('add')}
        </button>
      </fieldset>
      <Extras kind={kind} initial={initial} data={data} />
      {error && <p role="alert">{t('selectRole')}</p>}
      <button disabled={incomplete} className="primary-button">
        {t('previewSave')}
      </button>
    </form>
  )
}
