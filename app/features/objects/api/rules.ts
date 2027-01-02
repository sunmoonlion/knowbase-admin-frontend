import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { z } from 'zod'
import {
  domain,
  desk,
  receipt,
  impact,
  type Change,
  type Command,
  type Desk,
  type Mandate,
  type Receipt,
  type Impact,
} from '@/contracts/object-rules'
import { requestJson } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'
import { useDecision, type DecisionWork } from '@/lib/api/use-decision'

export const root = '/api/admin/v1/user-data/objects'
export type Staff = { actor: string; csrfToken: string; zh: boolean }

export const options = {
  retry: false,
  gcTime: 0,
  refetchOnWindowFocus: 'always',
  refetchOnMount: 'always',
} as const
export function useDomains(actor: string): UseQueryResult<Mandate[]> {
  return useQuery({
    ...options,
    queryKey: ['objects', actor],
    queryFn: () => readJson(domain.array(), root),
  })
}

export async function preview(staff: Staff, key: string, body: Change): Promise<Impact> {
  return impact.parse(
    await requestJson<unknown>(root + '/' + key + '/rules/preview', {
      body,
      method: 'POST',
      csrfToken: staff.csrfToken,
    }),
  )
}

type Result = { query: UseQueryResult<Desk>; work: DecisionWork<Command, Receipt> }
export function useRuleDesk(staff: Staff, grant: Mandate): UseQueryResult<Desk> {
  const key = grant.domain
  const path = root + '/' + key + '/rules'
  return useQuery({
    ...options,
    queryKey: ['objects', staff.actor, key, grant.assignment],
    queryFn: async () => {
      const view = await readJson(desk, path)
      if (
        view.domain !== key ||
        view.assignment !== grant.assignment ||
        [view.active, view.draft, view.previous].some(
          (item) => item && (item.domain !== key || item.revision > view.revision),
        ) ||
        (view.draft && (view.draft.revision !== view.revision || view.draft.action !== 'save')) ||
        (view.active && view.active.action !== 'publish')
      )
        throw new Error('Changed object scope')
      return view
    },
  })
}

export function useRules(staff: Staff, grant: Mandate): Result {
  const key = grant.domain
  const path = root + '/' + key + '/rules'
  const query = useRuleDesk(staff, grant)
  const work = useDecision<Command, Receipt>({
    storage: 'objects.rules.' + staff.actor + '.' + key,
    schema: receipt,
    csrfToken: staff.csrfToken,
    refresh: async () => (await query.refetch()).error,
    prepare: (input, operation) => ({ path, body: { ...input, operation }, reference: operation }),
    lookup: (id) =>
      z.uuid().safeParse(id).success
        ? {
            path: root + '/receipts/' + id,
            matches: (value) => value.domain === key && value.operation === id,
          }
        : null,
    matches: (value, input) =>
      value.action === input.action &&
      value.reason === input.reason &&
      value.impact.digest === input.digest &&
      value.revision === input.expected + 1 &&
      value.proposal ===
        (input.action === 'save'
          ? value.operation
          : input.action === 'publish'
            ? query.data?.draft?.operation
            : query.data?.active?.proposal),
  })
  return { query, work }
}
