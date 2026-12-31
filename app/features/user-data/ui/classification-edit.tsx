import { useTranslations } from 'next-intl'
import { useState } from 'react'
import type { Edit, Mapping } from '@/contracts/classification'
import type { Directory } from '../model/classification'

function Mappings({ rows }: { rows: Mapping[] }) {
  const t = useTranslations('classification')
  const [entries, set] = useState<(Mapping | null)[]>(rows)
  return (
    <fieldset className="space-y-3">
      <legend>{t('mappings')}</legend>
      {entries.map(
        (row, i) =>
          row && (
            <fieldset key={i} className="grid grid-cols-1 gap-3 rounded border p-3 sm:grid-cols-2">
              <legend>{t('mapping', { n: i + 1 })}</legend>
              {(['provider', 'catalog', 'revision', 'name', 'external_code', 'basis'] as const).map(
                (key) => (
                  <label key={key} className="schema-field">
                    {t(key)}
                    <input
                      name={key}
                      defaultValue={row[key] ?? ''}
                      required={key !== 'external_code'}
                      maxLength={key === 'basis' ? 1024 : 128}
                      readOnly={row.scope === 'original'}
                    />
                  </label>
                ),
              )}
              <label className="schema-field">
                {t('scope')}
                <select name="scope" defaultValue={row.scope}>
                  {(row.scope === 'original'
                    ? (['original'] as const)
                    : (['exact', 'partial', 'broader'] as const)
                  ).map((type) => (
                    <option value={type} key={type}>
                      {t(type)}
                    </option>
                  ))}
                </select>
              </label>
              {row.scope !== 'original' && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => set(entries.map((r, j) => (i === j ? null : r)))}
                >
                  {t('remove')}
                </button>
              )}
            </fieldset>
          ),
      )}
      <button
        type="button"
        className="secondary-button"
        onClick={() =>
          set([
            ...entries,
            {
              provider: '',
              catalog: '',
              name: '',
              revision: '',
              external_code: null,
              basis: '',
              scope: 'exact',
            },
          ])
        }
      >
        {t('addMapping')}
      </button>
    </fieldset>
  )
}

function mappings(form: FormData) {
  return form.getAll('scope').map((scope, i) => ({
    scope: String(scope),
    ...Object.fromEntries(
      ['provider', 'catalog', 'revision', 'name', 'basis', 'external_code'].map((k) => [
        k,
        String(form.getAll(k)[i]).trim() || null,
      ]),
    ),
  }))
}

export function EditorForm({
  edit,
  dir,
  save,
  cancel,
}: {
  edit: Edit
  dir: Directory
  save: (body: Record<string, unknown>) => void
  cancel: () => void
}) {
  const t = useTranslations('classification')
  const { node } = edit
  const existing = dir.byCode.has(node.code)
  const [parent, setParent] = useState(node.parent ?? '')
  const options = dir.nodes.filter(
    (n) =>
      n.code !== node.code &&
      (node.kind === 'industry'
        ? n.kind === 'industry'
        : n.kind === 'specialty' && n.industry === node.industry),
  )
  function submit(form: FormData) {
    const fields = Object.fromEntries(
      ['label', 'meaning', 'boundary'].map((k) => [k, String(form.get(k)).trim()]),
    )
    save({
      version: edit.version,
      draft: edit.draft,
      place_before: form.get('place_before') || null,
      node: {
        ...node,
        ...fields,
        code: node.code || null,
        parent: parent || null,
        active: form.has('active'),
        ...(node.kind === 'industry' ? { mappings: mappings(form) } : {}),
      },
    })
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit(new FormData(e.currentTarget))
      }}
    >
      <h3>
        {t(node.kind)} · {dir.path(node)} {node.code}
      </h3>
      {existing && <p>{t('meaningLocked')}</p>}
      {(['label', 'meaning', 'boundary'] as const).map((k) => (
        <label className="schema-field" key={k}>
          {t(k)}
          <textarea
            name={k}
            rows={k === 'label' ? 1 : 2}
            maxLength={k === 'label' ? 128 : 1024}
            defaultValue={node[k]}
            required
            readOnly={existing && k !== 'label'}
          />
        </label>
      ))}
      <label className="schema-field">
        {t('parent')}
        <select value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">{t('top')}</option>
          {options
            .filter((n) => n.active || n.code === node.parent)
            .map((n) => (
              <option key={n.code} value={n.code}>
                {dir.path(n)}
              </option>
            ))}
        </select>
      </label>
      <label className="schema-field">
        {t('before')}
        <select
          key={parent}
          name="place_before"
          defaultValue={parent === (node.parent ?? '') ? (edit.place_before ?? '') : ''}
        >
          <option value="">{t('stay')}</option>
          {options
            .filter((n) => (n.parent ?? '') === parent)
            .map((n) => (
              <option key={n.code} value={n.code}>
                {n.label}
              </option>
            ))}
        </select>
      </label>
      <label className="flex gap-2">
        <input type="checkbox" name="active" defaultChecked={node.active} />
        {t('active')}
      </label>
      {node.kind === 'industry' && dir.global?.edit && <Mappings rows={node.mappings} />}
      <div className="reference-actions">
        <button type="submit" className="primary-button">
          {t('save')}
        </button>
        <button type="button" className="secondary-button" onClick={cancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
