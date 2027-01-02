import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { graphOptions, suffix } from '@/lib/object-queries'
import { GraphFailure, Paging } from '@/components/common/object-view'
import { graph, type Desk } from '../api/assertions'

export function Choose({
  desk,
  name,
  type,
}: {
  desk: Desk
  name: 'subject' | 'target' | 'identity'
  type: string
}): React.JSX.Element {
  const { zh } = desk.staff
  const [q, find] = useState('')
  const [pages, page] = useState<string[]>([])
  const target = graph(desk)
  const url = '/records' + suffix({ entity: type, q, cursor: pages.at(-1) })
  const data = useQuery({
    ...graphOptions,
    queryKey: ['object', target.scope, url],
    queryFn: () => target.list(url),
  })
  const title = {
    subject: zh ? '主体' : 'Subject',
    target: zh ? '目标' : 'Target',
    identity: zh ? '已有对象' : 'Existing object',
  }[name]
  return (
    <div className="space-y-2">
      <label className="schema-field">
        {zh ? '查找' : 'Find '}
        {title} · {type}
        <input
          type="search"
          value={q}
          maxLength={200}
          onChange={(e) => {
            find(e.target.value)
            page([])
          }}
        />
      </label>
      {data.isError ? (
        <GraphFailure zh={zh} reload={() => void data.refetch()} />
      ) : !data.data ? (
        <p role="status">{zh ? '查询中…' : 'Searching…'}</p>
      ) : (
        <>
          <label className="schema-field">
            {title}
            <select name={name} key={url} required defaultValue="">
              <option value="" disabled>
                {zh ? '核对标识后选择' : 'Check identifier before selecting'}
              </option>
              {data.data.items.map((row) => (
                <option key={row.identity} value={row.identity}>
                  {row.label} · {row.namespace} · {row.identifier} · {row.identity.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {!data.data.items.length && (
            <p>{zh ? '当前范围没有可选对象。' : 'No available objects.'}</p>
          )}
          <Paging zh={zh} pages={pages} next={data.data.next_cursor} change={page} />
        </>
      )}
    </div>
  )
}
