import { statusLabels } from '@/components/common/object-view'
import { PeriodText } from '@/components/common/object-evidence'
import type { Case } from '@/contracts/object-identities'
import { Period } from './identity-period'

export function Impact({ zh, v }: { zh: boolean; v: Case }): React.JSX.Element | null {
  const data = v.impact
  const pending = v.status === 'submitted' ? v.history[0] : undefined
  if (!data)
    return pending?.claim?.basis ? (
      <p role="alert">
        {zh
          ? '原认定已失效。请退回重核。'
          : 'The selected approval is no longer available. Return for review.'}
      </p>
    ) : null
  const attach = data.kind === 'attach'
  return (
    <section className="min-w-0 space-y-2 rounded-lg border p-3 break-all">
      <h4 className="font-semibold">
        {attach
          ? zh
            ? '沿用对象的影响'
            : 'Impact on the selected object'
          : zh
            ? '当前认定和更正影响'
            : 'Current approval and impact'}
      </h4>
      <p>
        {attach
          ? zh
            ? '按新证据增加名称和标识。沿用原对象编号，原有依据和期间分别保留。'
            : 'Record the new name and identifier on the same object. Existing sources keep their own terms.'
          : zh
            ? '本次只更正这份依据记载的名称和期间。对象编号不变，原裁定与历史引用保留。'
            : 'Correct only this source’s name and term. The identity, earlier decisions and historical references are retained.'}
      </p>
      <Period zh={zh} v={data.current} />
      <p>
        {data.current.namespace} · {data.current.identifier} · {data.current.edition}
      </p>
      <p>
        {zh ? '对象标识' : 'Object ID'} · {data.current.identity}
      </p>
      <p>
        {zh ? '原认定号' : 'Original approval'} · <code>{data.current.operation}</code>
      </p>
      {pending?.claim && (
        <>
          <h5 className="font-semibold">{zh ? '待复核内容' : 'Proposed change'}</h5>
          <Period zh={zh} v={pending.claim} />
          {pending.impact !== data.digest && (
            <p role="alert">
              {zh
                ? '提交后影响已变化。请退回重核，不能沿用原预览。'
                : 'The impact changed after submission. Return for another comparison before approval.'}
            </p>
          )}
        </>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '其他名称与标识' : 'Other names and identifiers'} {data.names.length}
        </summary>
        {data.names.map((a) => (
          <div key={a.operation} className="border-t py-2">
            <Period zh={zh} v={a} />
            <p>
              {a.namespace} · {a.identifier} · {a.edition}
            </p>
          </div>
        ))}
      </details>
      <details open>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '关联关系及属性' : 'Relationships and attributes'} {data.links.length}
        </summary>
        {data.links.map((l) => (
          <div key={l.assertion} className="border-t py-2">
            <p>
              {l.caption} · {statusLabels[l.state][zh ? 0 : 1]} · {zh ? '修订' : 'Revision'}{' '}
              {l.revision} · {l.assertion}
            </p>
            <p>
              {l.subject} {l.target && '→ ' + l.target}
            </p>
            <PeriodText value={l} zh={zh} />
            <p>
              {zh ? '依据' : 'Evidence'} {l.basis} · {zh ? '待核' : 'Pending'} {l.pending}
            </p>
          </div>
        ))}
      </details>
      <details>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '引用原认定的公开记录' : 'Public records referencing this approval'}{' '}
          {data.references.length}
        </summary>
        {data.references.map((r) => (
          <p key={r}>{r}</p>
        ))}
      </details>
    </section>
  )
}
