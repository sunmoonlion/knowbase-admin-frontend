'use client'

import { useState } from 'react'
import { denied } from '@/lib/api/use-decision'
import { useDomains, type Staff } from '../api/rules'
import { Rules } from './rules'
import { Identities } from './identities'

export function ObjectDesk({ staff }: { staff: Staff }): React.JSX.Element {
  const { zh } = staff
  const [key, select] = useState('')
  const [identities, showIdentities] = useState(false)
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
        <select value={grant?.domain ?? ''} onChange={(e) => select(e.target.value)}>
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
            <button
              className={identities ? 'secondary-button' : 'primary-button'}
              aria-pressed={!identities}
              onClick={() => showIdentities(false)}
            >
              {zh ? '类型与规则' : 'Types and rules'}
            </button>
            <button
              className={identities ? 'primary-button' : 'secondary-button'}
              aria-pressed={identities}
              onClick={() => showIdentities(true)}
            >
              {zh ? '身份核对' : 'Identity review'}
            </button>
          </div>
          {identities ? (
            <Identities key={grant.assignment} staff={staff} grant={grant} />
          ) : (
            <Rules key={grant.assignment} staff={staff} grant={grant} />
          )}
        </>
      )}
    </div>
  )
}
