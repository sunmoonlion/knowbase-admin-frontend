import { useState } from 'react'
import { endings, precision } from '@/contracts/object-view'
import type { Term } from '@/contracts/object-identities'
const ends = {
  known: ['已知结束时间', 'Known end'],
  ongoing: ['明确持续有效', 'Explicitly ongoing'],
  unknown: ['结束时间未知', 'End unknown'],
}
const units = {
  year: ['年', 'Year'],
  month: ['月', 'Month'],
  day: ['日', 'Day'],
  instant: ['时刻', 'Instant'],
}
export function Period({ zh, v }: { zh: boolean; v: Term }): React.JSX.Element {
  const n = zh ? 0 : 1
  return (
    <p>
      {v.label} · {units[v.precision][n]} · {v.since} — {v.until ?? ends[v.ending][n]}{' '}
      {v.until && (zh ? '（不含）' : '(exclusive)')}
    </p>
  )
}
export function periodInput(data: FormData): {
  precision: FormDataEntryValue | null
  ending: FormDataEntryValue | null
  since: string
  until: string | null
} {
  return {
    precision: data.get('precision'),
    ending: data.get('ending'),
    since: String(data.get('since')).trim(),
    until: String(data.get('until') ?? '').trim() || null,
  }
}

export function PeriodFields({
  zh,
  zone,
  initial,
}: {
  zh: boolean
  zone: string
  initial?: Term
}): React.JSX.Element {
  const n = zh ? 0 : 1
  const [end, change] = useState<Term['ending']>(initial?.ending ?? 'unknown')
  return (
    <>
      <p className="text-sm">
        {zh
          ? '按原文精度填写。年、月、日从当地期初零时起算，结束时点不包含在内。'
          : 'Use the source precision. Calendar terms start at local midnight and exclude the end.'}{' '}
        {zone}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="schema-field">
          {zh ? '时间精度' : 'Precision'}
          <select name="precision" defaultValue={initial?.precision ?? 'day'}>
            {precision.options.map((u) => (
              <option value={u} key={u}>
                {units[u][n]}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field">
          {zh ? '结束条件' : 'End condition'}
          <select name="ending" value={end} onChange={(e) => change(endings.parse(e.target.value))}>
            {endings.options.map((u) => (
              <option value={u} key={u}>
                {ends[u][n]}
              </option>
            ))}
          </select>
        </label>
        <label className="schema-field">
          {zh ? '开始时间（含时区）' : 'Start with offset'}
          <input
            name="since"
            defaultValue={initial?.since}
            required
            placeholder="2026-01-01T00:00:00+08:00"
          />
        </label>
        {end === 'known' && (
          <label className="schema-field">
            {zh ? '结束时间（含时区）' : 'End with offset'}
            <input
              name="until"
              defaultValue={initial?.until ?? ''}
              required
              placeholder="2027-01-01T00:00:00+08:00"
            />
          </label>
        )}
      </div>
    </>
  )
}
