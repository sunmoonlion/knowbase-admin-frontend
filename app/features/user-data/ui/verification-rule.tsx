import { useState } from 'react'
import { change, mode, proof, requirements, type Rule } from '@/contracts/verification'

const terms = {
  latest: ['当前最新有效', 'Latest effective version'],
  as_of: ['截至指定时点有效', 'Effective at cutoff'],
  release: ['正式披露', 'Release'],
  correction: ['更正', 'Correction'],
  effective: ['生效', 'Takes effect'],
  withdrawal: ['撤回', 'Withdrawal'],
  expiry: ['失效', 'Expiry'],
  sequence: ['连续变更序号', 'Change sequence'],
  manifest: ['封闭区间清单', 'Closed interval manifest'],
  history: ['历史记录', 'History'],
  snapshot: ['时点快照', 'Point snapshot'],
}

export function Conditions({ zh, rule }: { zh: boolean; rule: Rule }): React.JSX.Element {
  const t = (code: keyof typeof terms): string => terms[code][zh ? 0 : 1]
  const unit = zh ? ' 秒' : ' s'
  return (
    <div className="mt-2 space-y-2">
      <p>{rule.modes.map(t).join(' · ')}</p>
      <p>
        {zh ? '默认允许滞后 ' : 'Default lag '}
        {rule.default_seconds}
        {unit} · {zh ? '强制上限 ' : 'Hard limit '}
        {rule.maximum_seconds}
        {unit}
      </p>
      <p>
        {zh ? '须检查' : 'Required checks'} · {rule.changes.map(t).join(' / ')}
      </p>
      <p>
        {zh ? '认可证据' : 'Accepted proof'} · {rule.evidence.map(t).join(' / ')}
      </p>
      <ol className="list-inside list-decimal">
        {rule.groups.map((g, i) => (
          <li key={i}>
            {g.combine
              ? zh
                ? '可互补'
                : 'May combine'
              : zh
                ? '单一来源须证明全范围'
                : 'One source must cover all'}{' '}
            · {g.sources.join(' / ')}
          </li>
        ))}
      </ol>
      <p>
        {rule.allow_known
          ? zh
            ? '未能核实时，仍须方法允许并获本人同意。'
            : 'If verification fails, the method and user must both allow a known version.'
          : zh
            ? '未能核实时禁止改用已知版。'
            : 'No known version fallback when unverified.'}
      </p>
    </div>
  )
}

export function Draft({ zh, initial }: { zh: boolean; initial?: Rule }): React.JSX.Element {
  const [groups, setGroups] = useState(initial?.groups ?? [{ sources: [], combine: false }])
  function checks(
    name: string,
    title: string,
    options: (keyof typeof terms)[],
    values: readonly string[] = [],
  ): React.JSX.Element {
    return (
      <fieldset className="flex flex-wrap gap-3">
        <legend className="pb-2 font-medium">{title}</legend>
        {options.map((k) => (
          <label key={k}>
            <input type="checkbox" name={name} value={k} defaultChecked={values.includes(k)} />{' '}
            {terms[k][zh ? 0 : 1]}
          </label>
        ))}
      </fieldset>
    )
  }
  return (
    <>
      {checks('modes', zh ? '适用选版条件' : 'Applies to', mode.options, initial?.modes)}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="schema-field">
          {zh ? '默认允许滞后（秒）' : 'Default lag (seconds)'}
          <input
            type="number"
            name="default_seconds"
            min={0}
            max={2147483647}
            defaultValue={initial?.default_seconds}
            required
          />
        </label>
        <label className="schema-field">
          {zh ? '不可放宽的最长滞后（秒）' : 'Mandatory limit (seconds)'}
          <input
            type="number"
            name="maximum_seconds"
            min={0}
            max={2147483647}
            defaultValue={initial?.maximum_seconds}
            required
          />
        </label>
      </div>
      {checks(
        'changes',
        zh ? '须检查的变更' : 'Changes to check',
        change.options,
        initial?.changes,
      )}
      {checks(
        'evidence',
        zh ? '认可的证据' : 'Accepted evidence',
        proof.options,
        initial?.evidence,
      )}
      <fieldset className="space-y-3">
        <legend>{zh ? '须分别证明的来源组' : 'Independent source groups'}</legend>
        <p className="text-muted-foreground">
          {zh
            ? '每行一个原始来源编号。各组须独立覆盖全范围，同一原始来源只能列一次。'
            : 'One original source ID per line. Each group must prove the full scope independently. List each source once.'}
        </p>
        {groups.map((group, i) => (
          <div className="space-y-2" key={i}>
            <label className="schema-field">
              {zh ? '来源组 ' : 'Group '}
              {i + 1}
              <textarea name="sources" rows={2} required defaultValue={group.sources.join('\n')} />
            </label>
            <label>
              <input type="checkbox" name={'combine' + i} defaultChecked={group.combine} />{' '}
              {zh ? '允许本组来源互补' : 'Allow complementary coverage in this group'}
            </label>
          </div>
        ))}
        <div className="reference-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={groups.length >= 16}
            onClick={() => setGroups([...groups, { sources: [], combine: false }])}
          >
            {zh ? '加一组' : 'Add group'}
          </button>
          {groups.length > 1 && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => setGroups(groups.slice(0, -1))}
            >
              {zh ? '移除最后一组' : 'Remove last group'}
            </button>
          )}
        </div>
      </fieldset>
      <label>
        <input type="checkbox" name="allow_known" defaultChecked={initial?.allow_known} />{' '}
        {zh
          ? '方法允许且本人同意时，可另办改用已知版'
          : 'Allow a known version with method and user approval'}
      </label>
    </>
  )
}

export function readRule(data: FormData): ReturnType<typeof requirements.safeParse> {
  return requirements.safeParse({
    modes: data.getAll('modes'),
    default_seconds: Number(data.get('default_seconds')),
    maximum_seconds: Number(data.get('maximum_seconds')),
    changes: data.getAll('changes'),
    evidence: data.getAll('evidence'),
    groups: data.getAll('sources').map((v, i) => ({
      sources: String(v)
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      combine: data.has('combine' + i),
    })),
    allow_known: data.has('allow_known'),
  })
}
