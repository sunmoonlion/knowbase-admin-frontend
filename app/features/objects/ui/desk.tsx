'use client'

import { useState } from 'react'
import { denied } from '@/lib/api/use-decision'
import { useDomains, type Staff } from '../api/rules'
import { Rules } from './rules'
import { Identities } from './identities'
import { Registry, Assertions } from './assertions'
const tabs = [
  ['类型与规则', 'Types and rules'],
  ['身份核对', 'Identity review'],
  ['对象名录', 'Objects'],
  ['关系与属性审核', 'Review relations and attributes'],
]

export function ObjectDesk({ staff }: { staff: Staff }): React.JSX.Element {
  const { zh } = staff
  const [key, select] = useState('')
  const [tab, setTab] = useState(0)
  const [assertion, inspect] = useState('')
  function open(tab: number, id = ''): void {
    inspect(id)
    setTab(tab)
  }
  const grants = useDomains(staff.actor)
  if (denied(grants.error))
    return (
      <p role="alert">
        {zh ? '岗位已变化，请返回治理控制台。' : 'Role changed. Return to the dashboard.'}
      </p>
    )
  if (grants.isError)
    return (
      <button className="secondary-button" onClick={() => void grants.refetch()}>
        {zh ? '重查分派' : 'Reload assignments'}
      </button>
    )
  if (!grants.data) return <p role="status">{zh ? '读取分派中…' : 'Loading assignments…'}</p>
  if (!grants.data.length) return <p>{zh ? '暂无获准管理的对象领域。' : 'No assigned domains.'}</p>
  const grant = key ? grants.data.find((g) => g.domain === key) : grants.data[0]
  return (
    <div className="min-w-0 space-y-4">
      <label className="schema-field max-w-sm">
        {zh ? '对象领域' : 'Object domain'}
        <select
          value={grant?.domain ?? ''}
          onChange={(e) => {
            select(e.target.value)
            open(0)
          }}
        >
          {!grant && (
            <option value="" disabled>
              {zh ? '请重新选择分派' : 'Select an assignment'}
            </option>
          )}
          {grants.data.map((g) => (
            <option key={g.assignment} value={g.domain}>
              {g.domain}
            </option>
          ))}
        </select>
      </label>
      {grant && (
        <>
          <div className="flex flex-wrap gap-2">
            {tabs.map((title, index) => (
              <button
                key={title[1]}
                className={tab === index ? 'primary-button' : 'secondary-button'}
                aria-pressed={tab === index}
                onClick={() => open(index)}
              >
                {title[zh ? 0 : 1]}
              </button>
            ))}
          </div>
          {tab === 0 ? (
            <Rules key={grant.assignment} staff={staff} grant={grant} />
          ) : tab === 1 ? (
            <Identities key={grant.assignment} staff={staff} grant={grant} />
          ) : tab === 2 ? (
            <Registry
              key={grant.assignment}
              staff={staff}
              grant={grant}
              inspect={(id) => open(3, id)}
            />
          ) : (
            <Assertions key={grant.assignment} staff={staff} grant={grant} initial={assertion} />
          )}
        </>
      )}
    </div>
  )
}
