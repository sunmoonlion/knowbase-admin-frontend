import { useState, type ReactNode } from 'react'
import { fieldNames, button, input } from '@/components/common/object-evidence'
import { GraphFailure } from '@/components/common/object-view'
import type { PublicRead } from '@/contracts/governed-editions'
import type { Source, Support } from '@/contracts/object-assertions'
import type { Field } from '@/contracts/object-view'
import { denied } from '@/lib/api/use-recorded'
import { useSources, useCitation, type Desk, type Read, type Result } from '../api/assertions'

const issues = {
  denied: ['当前分派或证据已不可用。', 'The assignment or evidence is no longer available.'],
  invalid: ['请核对版本、段号或读取号。', 'Check the edition, part or read ID.'],
  changed: ['版本或读取权限已变化。', 'The edition or access changed.'],
  unavailable: ['暂时无法核对读取结果。', 'Could not check this read.'],
  unknown: ['读取结果待核。仅按原号查回。', 'Check the original read ID before continuing.'],
  storage: ['无法保留读取号，未发起读取。', 'Could not store the read ID. No request sent.'],
}
export function Restricted({ zh }: { zh: boolean }): React.JSX.Element {
  return <p role="alert">{issues.denied[zh ? 0 : 1]}</p>
}

function ReadReceipt({ read, zh }: { read: Read; zh: boolean }): React.JSX.Element {
  const { pending, busy, receipt, failure } = read
  return (
    <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
      {failure && <p role="alert">{issues[failure][zh ? 0 : 1]}</p>}
      {pending ? (
        <>
          <p>
            {zh ? '待读取号' : 'Pending read'} · {pending}
          </p>
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => void read.lookup(pending)}
          >
            {zh ? '查回原读取' : 'Find original read'}
          </button>
        </>
      ) : (
        <details>
          <summary className="cursor-pointer py-2">
            {zh ? '核对以往读取' : 'Check a past read'}
          </summary>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void read.lookup(String(new FormData(e.currentTarget).get('id')).trim())
            }}
          >
            <label>
              {zh ? '原读取号' : 'Read ID'}
              <input required name="id" className={input} maxLength={36} />
            </label>
            <button className={button} disabled={busy}>
              {zh ? '查读取回执' : 'Check receipt'}
            </button>
          </form>
        </details>
      )}
      {receipt && (
        <p role="status">
          {zh ? '读取号' : 'Read ID'} · {receipt.operation} ·{' '}
          {fieldNames[receipt.field][zh ? 0 : 1]} {receipt.part + 1}
          {receipt.content === null && (
            <> · {zh ? '仅核对回执，不回放原文。' : 'Receipt only, no content replay.'}</>
          )}
        </p>
      )}
    </div>
  )
}

function choices(item: Source): PublicRead[] {
  return [
    { field: 'original', pin: item.edition, part: 0 },
    ...item.readings.map((r) => ({ field: r.field, part: 0, pin: r.pin })),
  ]
}
function same(a: PublicRead, b: PublicRead): boolean {
  return a.field === b.field && a.pin === b.pin
}

function Lines({
  value,
  exact,
  zh,
  line,
  choose,
}: {
  value: Result
  exact?: Support
  zh: boolean
  line: number
  choose: (line: number) => void
}): React.JSX.Element {
  const text = value.content ?? ''
  const lines =
    value.field === 'table'
      ? tableRows(text)
      : text.split(/\r\n|[\r\n\u000b\f\u001c-\u001e\u0085\u2028\u2029]/)
  if (lines.at(-1) === '') lines.pop()
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend>{zh ? '本段中的原文行' : 'Line within the cited part'}</legend>
      {lines.map((text, i) => (
        <label
          key={i}
          className={
            'flex min-h-11 min-w-0 items-start gap-2 rounded-md p-2 ' +
            (line === i + 1 ? 'bg-sky-500/15' : '')
          }
        >
          <input
            type="radio"
            checked={line === i + 1}
            name="source-line"
            disabled={!!exact || !text.trim()}
            onChange={() => choose(i + 1)}
          />
          <span>{i + 1}</span>
          <span className="min-w-0 font-mono text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
            {text}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
function tableRows(text: string): string[] {
  const rows: unknown = JSON.parse(text)
  if (!Array.isArray(rows)) throw new Error('Expected rows')
  return rows.map((row: unknown) => JSON.stringify(row))
}
type Props = { desk: Desk; exact?: Support; children: (receipt: Result, line: number) => ReactNode }
export function CitationReader({ desk: d, exact, children }: Props): React.JSX.Element {
  const { zh } = d.staff
  const [q, find] = useState('')
  const [page, move] = useState(1)
  const [selection, select] = useState(exact?.arrival ?? '')
  const [opened, remember] = useState('')
  const [line, setLine] = useState(exact?.line ?? 0)
  const [part, setPart] = useState(exact?.part ?? 0)
  const list = useSources(d, q, page, exact?.edition)
  const source = list.data?.items.find((s) => s.arrival === selection)
  const read = useCitation(d, source?.edition ?? '')
  const locked = read.busy || !!read.pending
  const proof = read.receipt
  const options = source ? choices(source).filter((c) => !exact || same(c, exact)) : []
  const valid =
    source &&
    opened === source.arrival &&
    proof &&
    proof.edition === source.edition &&
    proof.content &&
    proof.part === part &&
    !read.failure &&
    !locked &&
    options.some((c) => same(c, proof))
  function open(s: Source, field: Field, pin: string): void {
    remember(s.arrival)
    setLine(exact?.line ?? 0)
    void read.send(
      { arrival: s.arrival, assignment: d.grant.assignment, field, pin, part },
      (r) =>
        r.edition === s.edition &&
        r.pin === pin &&
        r.field === field &&
        r.part === part &&
        !!r.content,
    )
  }
  function reset(page: number): void {
    move(page)
    remember('')
    select('')
    setLine(0)
    setPart(0)
  }
  if (denied(list.error) || read.failure === 'denied') return <Restricted zh={zh} />
  return (
    <section className="min-w-0 space-y-3 rounded-lg border p-3 [overflow-wrap:anywhere]">
      <h4 className="font-semibold">{zh ? '本人核对出处' : 'Check the source yourself'}</h4>
      <ReadReceipt read={read} zh={zh} />
      {list.isError ? (
        <GraphFailure zh={zh} reload={() => void list.refetch()} />
      ) : !list.data ? (
        <p role="status">{zh ? '正在核对来源…' : 'Checking sources…'}</p>
      ) : (
        <>
          {!exact && (
            <>
              <form
                className="flex min-w-0 flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  find(String(new FormData(e.currentTarget).get('q')).trim())
                  reset(1)
                }}
              >
                <label className="schema-field min-w-0 flex-1">
                  {zh ? '资料版、机构或公告' : 'Edition, issuer or publication'}
                  <input name="q" defaultValue={q} maxLength={200} />
                </label>
                <button className={button} disabled={locked}>
                  {zh ? '查找公开资料' : 'Find public material'}
                </button>
              </form>
              <ul className="divide-y">
                {list.data.items.map((s) => (
                  <li key={s.arrival}>
                    <button
                      type="button"
                      disabled={locked}
                      className="min-h-11 w-full rounded-md p-2 text-left text-sm aria-pressed:bg-sky-500/15"
                      aria-pressed={selection === s.arrival}
                      onClick={() => {
                        remember('')
                        select(s.arrival)
                        setLine(0)
                        setPart(0)
                      }}
                    >
                      <strong>
                        {s.issuer ?? s.channel} · {s.publication ?? s.original}
                      </strong>{' '}
                      · {zh ? '第 ' + s.version + ' 版' : 'Version ' + s.version} · {s.disclosed}
                      <span className="block">
                        {s.evidence} · {s.edition.slice(0, 8)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {!list.data.items.length && (
                <p>{zh ? '未找到可读的公开资料。' : 'No readable public material.'}</p>
              )}
              {(page > 1 || list.data.more) && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={button}
                    disabled={locked || page === 1}
                    onClick={() => reset(page - 1)}
                  >
                    {zh ? '上一组' : 'Previous'}
                  </button>
                  <button
                    type="button"
                    className={button}
                    disabled={locked || !list.data.more}
                    onClick={() => reset(page + 1)}
                  >
                    {zh ? '下一组' : 'Next'}
                  </button>
                </div>
              )}
            </>
          )}
          {selection && (!source || !options.length) && <Restricted zh={zh} />}
          {source && (
            <>
              <p>
                {source.channel} · {source.original} · {source.edition}
              </p>
              {!exact && (
                <label className="schema-field max-w-xs">
                  {zh ? '页或段（从 1 开始）' : 'Page or part (starts at 1)'}
                  <input
                    type="number"
                    disabled={locked}
                    min="1"
                    max="1000001"
                    step="1"
                    value={part < 0 ? '' : part + 1}
                    onChange={(e) => {
                      setPart(Number(e.target.value) - 1)
                      setLine(0)
                    }}
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                {options.map((c) => (
                  <button
                    type="button"
                    key={c.pin}
                    disabled={locked || !Number.isInteger(part) || part < 0 || part > 1000000}
                    className={button}
                    onClick={() => open(source, c.field, c.pin)}
                  >
                    {zh ? '查看' : 'Read '}
                    {fieldNames[c.field][zh ? 0 : 1]} · {part + 1}
                  </button>
                ))}
              </div>
              {valid && (
                <>
                  <Lines value={proof} line={line} choose={setLine} exact={exact} zh={zh} />
                  {line > 0 && (
                    <div key={proof.operation + '/' + line}>{children(proof, line)}</div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
