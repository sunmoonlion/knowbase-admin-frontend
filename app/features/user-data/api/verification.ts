import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { z } from 'zod'
import {
  assignments,
  decision,
  preview,
  type Assignment,
  type Preview,
  type Decision,
  type Change,
} from '@/contracts/verification'
import { readJson } from '@/lib/api/read-json'
import { useDecision, type DecisionWork } from '@/lib/api/use-decision'

const root = '/api/admin/v1/user-data/verification'
export type Staff = { actor: string; csrfToken: string; zh: boolean }

const options = {
  retry: false,
  gcTime: 0,
  refetchOnWindowFocus: 'always',
  refetchOnMount: 'always',
} as const

export function useAssignments(actor: string): UseQueryResult<Assignment[]> {
  return useQuery({
    ...options,
    queryKey: ['verification', actor],
    queryFn: () => readJson(assignments, root),
  })
}

export function useVerification(
  staff: Staff,
  { doc_type, purpose }: Assignment,
): { query: UseQueryResult<Preview>; work: DecisionWork<Change, Decision> } {
  const key = { doc_type, purpose }
  const assigned = (v: typeof key): boolean => v.doc_type === doc_type && v.purpose === purpose
  const query = useQuery({
    ...options,
    queryKey: ['verification', staff.actor, doc_type, purpose],
    queryFn: async () => {
      const snapshot = await readJson(preview, root + '/preview?' + new URLSearchParams(key))
      if (
        !assigned(snapshot) ||
        (snapshot.last?.revision ?? 0) !== snapshot.revision ||
        (snapshot.last && !assigned(snapshot.last)) ||
        (snapshot.active && !assigned(snapshot.active))
      )
        throw new Error('wrong scope')
      return snapshot
    },
  })
  const work = useDecision<Change, Decision>({
    storage: 'verification.' + staff.actor + '.' + doc_type + '.' + purpose,
    schema: decision,
    csrfToken: staff.csrfToken,
    refresh: async () => (await query.refetch()).error,
    prepare: (request, operation) => ({
      path: root,
      body: { ...key, ...request, operation },
      reference: operation + '@' + request.expected,
    }),
    lookup: (id) => {
      const [operation, rev, ...extra] = id.split('@')
      if (!z.uuid().safeParse(operation).success || extra.length || !/^\d{1,10}$/.test(rev))
        return null
      return {
        path: root + '/receipts/' + operation + '?expected=' + rev,
        matches: (value) =>
          value.operation === operation && assigned(value) && value.revision === Number(rev) + 1,
      }
    },
    matches: (value, request) =>
      value.action === request.action &&
      value.reason === request.reason &&
      value.impact.digest === request.impact &&
      (request.action === 'save'
        ? JSON.stringify(value.requirements) === JSON.stringify(request.requirements)
        : value.proposal ===
          (request.action === 'publish'
            ? query.data?.last?.operation
            : query.data?.active?.proposal)),
  })
  return { query, work }
}
