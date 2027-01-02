import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import type { Mandate } from '@/contracts/object-rules'
import {
  board,
  comparison,
  receipt,
  type Instruction,
  type Result,
  type Status,
} from '@/contracts/object-identities'
import { suffix } from '@/lib/object-queries'
import type { Desk } from './assertions'
import { readJson } from '@/lib/api/read-json'
import { useDecision } from '@/lib/api/use-decision'
import { options, root, type Staff } from './rules'

export type Filters = { q: string; status: Status | ''; page: number }
export function useComparison({ staff, grant }: Desk, selected: string, identity?: string) {
  const path = root + '/' + grant.domain + '/identities/' + selected
  return useQuery({
    ...options,
    enabled: !!selected,
    queryKey: ['identities', staff.actor, grant.domain, grant.assignment, selected, identity],
    queryFn: async () => {
      const item = await readJson(comparison, path + suffix({ identity }))
      if (
        item.candidate !== selected ||
        (identity && (item.impact?.kind !== 'attach' || item.impact.current.identity !== identity))
      )
        throw new Error('Changed identity case')
      return item
    },
  })
}
export function useIdentities(staff: Staff, grant: Mandate, filters: Filters, selected: string) {
  const path = root + '/' + grant.domain + '/identities'
  const scope = ['identities', staff.actor, grant.domain, grant.assignment]
  const params = new URLSearchParams({ q: filters.q, page: String(filters.page) })
  if (filters.status) params.set('status', filters.status)
  const list = useQuery({
    ...options,
    queryKey: [...scope, filters],
    queryFn: () => readJson(board, path + '?' + params.toString()),
  })
  const detail = useComparison({ staff, grant }, selected)
  async function refresh(): Promise<Error | null> {
    const result = await list.refetch()
    if (result.error || !selected) return result.error
    return (await detail.refetch()).error
  }
  const work = useDecision<Instruction, Result>({
    storage: 'objects.identities.' + staff.actor + '.' + grant.domain,
    schema: receipt,
    csrfToken: staff.csrfToken,
    refresh,
    prepare: (input, operation) => ({ path, body: { ...input, operation }, reference: operation }),
    lookup: (id) =>
      z.uuid().safeParse(id).success
        ? {
            path: root + '/identity-receipts/' + id,
            matches: (value) => value.operation === id && value.domain === grant.domain,
          }
        : null,
    matches: (value, input) =>
      value.action === input.action &&
      (input.action === 'scan'
        ? value.rule === input.rule
        : value.candidate === input.candidate &&
          value.revision === input.expected + 1 &&
          value.rule === detail.data?.rule),
  })
  return { list, detail, work, refresh }
}
