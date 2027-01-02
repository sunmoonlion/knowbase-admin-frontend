import { type ReactNode } from 'react'
import { formats, type Desk, type Rule } from '@/contracts/object-rules'

type Name = Rule['entities'][number]
const blank: Name = { code: '', name: '', meaning: null }
export function initial(view: Desk): Rule {
  return (
    (view.draft ?? view.active ?? view.previous)?.rule ?? {
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      since: '',
      until: null,
      entities: [blank],
      identifiers: [],
      relations: [],
      attributes: [],
    }
  )
}

type RowProps<T> = {
  title: string
  add: string
  remove: string
  list: T[]
  empty: T
  onChange: (value: T[]) => void
  render: (item: T, edit: (item: Partial<T>) => void) => ReactNode
}
function Rows<T>({
  title,
  add,
  remove,
  list,
  empty,
  onChange,
  render,
}: RowProps<T>): React.JSX.Element {
  return (
    <section className="space-y-3">
      <h4 className="font-medium">{title}</h4>
      {list.map((item, i) => (
        <fieldset
          key={i}
          className="grid min-w-0 items-end gap-3 rounded-lg border p-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          <legend>
            {title} · {i + 1}
          </legend>
          {render(item, (delta) =>
            onChange(list.map((old, n) => (n === i ? { ...old, ...delta } : old))),
          )}
          <button
            type="button"
            className="secondary-button"
            onClick={() => onChange(list.filter((_, n) => n !== i))}
          >
            {remove}
          </button>
        </fieldset>
      ))}
      <button type="button" className="secondary-button" onClick={() => onChange([...list, empty])}>
        {add}
      </button>
    </section>
  )
}

const types = {
  text: ['文字', 'Text'],
  date: ['日期', 'Date'],
  number: ['数字', 'Number'],
  boolean: ['是或否', 'Boolean'],
  fact: ['标准事实引用', 'Standardized fact reference'],
}
export function RuleEditor({
  zh,
  view,
  value,
  onChange,
}: {
  zh: boolean
  view: Desk
  value: Rule
  onChange: (next: Rule) => void
}): React.JSX.Element {
  const t = (cn: string, en: string): string => (zh ? cn : en)
  const remove = t('移除此行', 'Remove row')
  const update = (fields: Partial<Rule>): void => onChange({ ...value, ...fields })
  const names = (
    row: Name,
    set: (patch: Partial<Name>) => void,
    kind: 'role' | 'term',
  ): React.JSX.Element => (
    <>
      <label className="schema-field">
        {t('类型代码', 'Type code')}
        <input
          value={row.code}
          required
          maxLength={48}
          onChange={(e) => set({ code: e.target.value })}
        />
      </label>
      <label className="schema-field">
        {t('显示名称', 'Display name')}
        <input
          value={row.name}
          required
          maxLength={200}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <label className="schema-field">
        {t('共享含义', 'Shared definition')}
        <select
          value={row.meaning ?? ''}
          onChange={(e) => set({ meaning: e.target.value || null })}
        >
          <option value="">{t('仅在图谱内使用', 'Graph only')}</option>
          {view.references
            .filter((r) => r.kind === kind)
            .map((r) => (
              <option key={r.version} value={r.version}>
                {r.name} · {r.revision} · {r.version.slice(0, 8)}
              </option>
            ))}
          {row.meaning && !view.references.some((r) => r.version === row.meaning) && (
            <option disabled value={row.meaning}>
              {t('原含义待重核', 'Review previous definition')}
            </option>
          )}
        </select>
      </label>
    </>
  )
  const endpoint = (title: string, code: string, set: (v: string) => void): React.JSX.Element => (
    <label className="schema-field">
      {title}
      <select required value={code} onChange={(e) => set(e.target.value)}>
        <option value="">{t('选择对象类型', 'Select a type')}</option>
        {value.entities.map(
          (x, i) =>
            x.code && (
              <option key={i} value={x.code}>
                {x.name} · {x.code}
              </option>
            ),
        )}
        {code && !value.entities.some((x) => x.code === code) && (
          <option disabled value={code}>
            {t('请重选', 'Recheck')} · {code}
          </option>
        )}
      </select>
    </label>
  )
  return (
    <div className="space-y-5">
      <p>
        {t(
          '代码以小写字母开头，可用小写字母、数字和下划线。业务时间请写出时区偏移。',
          'Use lowercase codes with digits or underscores, starting with a letter. Include the time offset.',
        )}
      </p>
      <div className="grid gap-3 lg:grid-cols-3">
        <label className="schema-field">
          {t('生效时间（含）', 'Starts at (inclusive)')}
          <input
            placeholder="2025-01-01T00:00:00+08:00"
            required
            value={value.since}
            onChange={(e) => update({ since: e.target.value })}
          />
        </label>
        <label className="schema-field">
          {t('停止时间（不含，可空）', 'Ends before (optional)')}
          <input
            placeholder="2027-01-01T00:00:00+08:00"
            value={value.until ?? ''}
            onChange={(e) => update({ until: e.target.value || null })}
          />
        </label>
        <label className="schema-field">
          {t('日期所用时区', 'Time zone for dates')}
          <input
            required
            placeholder="Asia/Shanghai"
            value={value.zone}
            onChange={(e) => update({ zone: e.target.value })}
          />
        </label>
      </div>
      <Rows
        title={t('对象类型', 'Entity types')}
        add={t('添加对象类型', 'Add entity type')}
        remove={remove}
        empty={blank}
        list={value.entities}
        onChange={(entities) => update({ entities })}
        render={(row, set) => names(row, set, 'role')}
      />
      {!view.sources.length && (
        <p>{t('暂无获准的标识来源。', 'No identifier sources are authorized.')}</p>
      )}
      <Rows<Rule['identifiers'][number]>
        title={t('来源标识', 'Source identifiers')}
        add={t('添加标识', 'Add identifier')}
        remove={remove}
        list={value.identifiers}
        empty={{
          channel: '',
          kind: '',
          namespace: '',
          entity: '',
          field: 'issuer',
          reliable: false,
        }}
        onChange={(identifiers) => update({ identifiers })}
        render={(row, set) => (
          <>
            <label className="schema-field">
              {t('获准来源', 'Approved source')}
              <select
                required
                value={view.sources.findIndex(
                  (s) => s.kind === row.kind && s.channel === row.channel,
                )}
                onChange={(e) => set(view.sources[Number(e.target.value)])}
              >
                <option value={-1} disabled>
                  {t('选择来源及类型', 'Select source and type')}
                </option>
                {view.sources.map((s, i) => (
                  <option key={i} value={i}>
                    {s.channel} · {s.kind}
                  </option>
                ))}
              </select>
            </label>
            {endpoint(t('标识对象', 'Identifies'), row.entity, (entity) => set({ entity }))}
            <label className="schema-field">
              {t('标识体系代码', 'Identifier namespace')}
              <input
                required
                value={row.namespace}
                onChange={(e) => set({ namespace: e.target.value })}
              />
            </label>
            <label className="schema-field">
              {t('原文位置', 'Source field')}
              <select
                value={row.field.split('.')[0]}
                onChange={(e) =>
                  set({ field: e.target.value === 'dimension' ? 'dimension.' : e.target.value })
                }
              >
                <option value="issuer">{t('披露方标识', 'Issuer ID')}</option>
                <option value="subject">{t('原始主体代码', 'Source subject code')}</option>
                <option value="dimension">{t('指定来源维度', 'Source dimension')}</option>
              </select>
            </label>
            {row.field.startsWith('dimension.') && (
              <label className="schema-field">
                {t('维度代码', 'Dimension code')}
                <input
                  required
                  value={row.field.slice(10)}
                  onChange={(e) => set({ field: 'dimension.' + e.target.value })}
                />
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={row.reliable}
                onChange={(e) => set({ reliable: e.target.checked })}
              />{' '}
              {t(
                '可靠标识，时段内唯一命中时可关联',
                'Reliable ID for unique matches within the period',
              )}
            </label>
          </>
        )}
      />
      <Rows<Rule['relations'][number]>
        title={t('关系方向', 'Relationship direction')}
        add={t('添加关系类型', 'Add relation type')}
        remove={remove}
        list={value.relations}
        empty={{ ...blank, source: '', target: '', exclusive: false }}
        onChange={(relations) => update({ relations })}
        render={(row, set) => (
          <>
            {names(row, set, 'term')}
            {endpoint(t('主体类型', 'From'), row.source, (source) => set({ source }))}
            {endpoint(t('客体类型', 'To'), row.target, (target) => set({ target }))}
            <label>
              <input
                type="checkbox"
                checked={row.exclusive}
                onChange={(e) => set({ exclusive: e.target.checked })}
              />{' '}
              {t('同一时段最多一个客体', 'At most one target per time interval')}
            </label>
          </>
        )}
      />
      <Rows<Rule['attributes'][number]>
        title={t('对象属性', 'Attributes')}
        add={t('添加属性', 'Add attribute')}
        remove={remove}
        list={value.attributes}
        empty={{ ...blank, source: '', value: 'text' }}
        onChange={(attributes) => update({ attributes })}
        render={(row, set) => (
          <>
            {names(row, set, 'term')}
            {endpoint(t('归属类型', 'Applies to'), row.source, (source) => set({ source }))}
            <label className="schema-field">
              {t('值的类型', 'Value type')}
              <select
                value={row.value}
                onChange={(e) => set({ value: formats.parse(e.target.value) })}
              >
                {formats.options.map((v) => (
                  <option value={v} key={v}>
                    {types[v][zh ? 0 : 1]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      />
    </div>
  )
}
