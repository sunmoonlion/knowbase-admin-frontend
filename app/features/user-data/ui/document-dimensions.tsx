import { useTranslations } from 'next-intl'
import { useState } from 'react'
import type { Dimension, Policy, Change } from '@/contracts/classification'

function policy({ code, active, required, when, choices, disabled }: Dimension): Policy {
  return { kind: 'dimension', code, active, required, when, choices, disabled }
}

export function DimensionDetail({
  fields,
  value,
}: {
  fields: Dimension[]
  value: Policy | Dimension
}) {
  const t = useTranslations('classification')
  const field = fields.find((f) => f.code === value.code)
  const parent = fields.find((f) => f.code === value.when?.field)
  const condition = parent?.choices.find((c) => c.code === value.when?.value)
  if (!field) return <p role="alert">{t('readFailed')}</p>
  return (
    <div className="space-y-1 break-words">
      <p className="font-medium">
        {field.label} · {field.code} · {t(value.active ? 'active' : 'stopped')}
      </p>
      <p>{field.meaning}</p>
      <p>
        {t('useHere')} · {t(field.operator)} · {t(value.required ? 'required' : 'optional')}
      </p>
      {value.when && (
        <p>
          {t('when')} · {parent?.label} · {condition?.label}
        </p>
      )}
      {value.choices.length > 0 && (
        <p>
          {value.choices
            .map((c) =>
              value.disabled.includes(c.code) ? t('inactiveOption', { label: c.label }) : c.label,
            )
            .join(' · ')}
        </p>
      )}
    </div>
  )
}

export function DimensionList({
  fields,
  start,
}: {
  fields: Dimension[]
  start?: (edit: Change) => void
}) {
  const t = useTranslations('classification')
  return (
    <section className="space-y-3">
      <h3>{t('dimensions')}</h3>
      {fields.map((f) => (
        <details key={f.code} className="rounded border p-3">
          <summary>
            {f.label} · {t(f.active ? 'active' : 'stopped')}
          </summary>
          <DimensionDetail fields={fields} value={f} />
          {start && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => start({ node: policy(f), place_before: null, version: 0 })}
            >
              {t('editDimension', { label: f.label })}
            </button>
          )}
        </details>
      ))}
    </section>
  )
}

export function DimensionForm({
  fields,
  initial,
  save,
  cancel,
}: {
  fields: Dimension[]
  initial: Policy
  save: (node: Policy) => void
  cancel: () => void
}) {
  const t = useTranslations('classification')
  const [value, set] = useState(initial)
  const [extra, setExtra] = useState('')
  const update = (patch: Partial<Policy>) => set({ ...value, ...patch })
  const parents = fields.filter((f) => f.active && f.code !== value.code && f.choices.length)
  const parent = parents.find((p) => p.code === value.when?.field)
  const duplicate = value.active && value.choices.some((c) => c.label === extra.trim())
  const missing =
    value.active &&
    value.choices.length > 0 &&
    value.disabled.length === value.choices.length &&
    !extra.trim()
  function submit() {
    const choices = [...value.choices]
    if (value.active && extra.trim())
      choices.push({ code: 'v_' + crypto.randomUUID().replaceAll('-', ''), label: extra.trim() })
    save({ ...value, choices })
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!missing && !duplicate) submit()
      }}
    >
      <DimensionDetail fields={fields} value={value} />
      <label className="flex min-h-10 items-center gap-2">
        <input
          type="checkbox"
          checked={value.active}
          onChange={(e) =>
            update(
              e.target.checked ? { active: true } : { active: false, required: false, when: null },
            )
          }
        />
        {t('active')}
      </label>
      {value.active && (
        <>
          <label className="flex min-h-10 items-center gap-2">
            <input
              type="checkbox"
              checked={value.required}
              onChange={(e) => update({ required: e.target.checked })}
            />
            {t('required')}
          </label>
          <label className="schema-field">
            {t('when')}
            <select
              value={parent?.code ?? ''}
              onChange={(e) => {
                const field = parents.find((p) => p.code === e.target.value)
                const first = field?.choices.find((c) => !field.disabled.includes(c.code))
                update({ when: field && first ? { field: field.code, value: first.code } : null })
              }}
            >
              <option value="">{t('always')}</option>
              {parents.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {parent && (
            <label className="schema-field">
              {t('containsValue')}
              <select
                value={value.when?.value}
                onChange={(e) => update({ when: { field: parent.code, value: e.target.value } })}
              >
                {parent.choices
                  .filter((c) => !parent.disabled.includes(c.code))
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {value.choices.length > 0 && (
            <fieldset>
              <legend>{t('selectable')}</legend>
              {value.choices.map((c) => (
                <label key={c.code} className="flex min-h-10 items-center gap-2 break-all">
                  <input
                    type="checkbox"
                    checked={!value.disabled.includes(c.code)}
                    onChange={(e) =>
                      update({
                        disabled: e.target.checked
                          ? value.disabled.filter((k) => k !== c.code)
                          : [...value.disabled, c.code],
                      })
                    }
                  />
                  {c.label}
                </label>
              ))}
              <label className="schema-field">
                {t('newOption')}
                <input maxLength={100} value={extra} onChange={(e) => setExtra(e.target.value)} />
              </label>
              {(missing || duplicate) && <p role="alert">{t('checkOptions')}</p>}
            </fieldset>
          )}
        </>
      )}
      <div className="reference-actions">
        <button type="submit" disabled={duplicate || missing} className="primary-button">
          {t('save')}
        </button>
        <button type="button" className="secondary-button" onClick={cancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
