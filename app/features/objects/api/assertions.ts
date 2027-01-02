import type { z } from 'zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { feedbackReceipt, type Reply, type FeedbackReceipt } from '@/contracts/object-feedback'
import { feedbackQueries, graphOptions, suffix, type GraphAPI } from '@/lib/object-queries'
import { id, records, fact } from '@/contracts/object-view'
import { delivery, type PublicRead } from '@/contracts/governed-editions'
import {
  account,
  detail,
  preview,
  queue,
  receipt,
  sources,
  type Instruction,
  type Receipt,
  type Plan,
  type Preview,
} from '@/contracts/object-assertions'
import type { Mandate } from '@/contracts/object-rules'
import { requestJson } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'
import { useDecision, type DecisionWork } from '@/lib/api/use-decision'
import { useRecorded } from '@/lib/api/use-recorded'
import { root, type Staff } from './rules'

export type Desk = { staff: Staff; grant: Mandate }
export type Work = DecisionWork<Instruction, Receipt>
export type Read = ReturnType<typeof useCitation>
export type Result = NonNullable<Read['receipt']>
export type Filter = { waiting: boolean; state: string; cursor?: string }
export const base = ({ grant }: Desk): string => root + '/' + grant.domain
const scope = ({ grant, staff }: Desk): string => staff.actor + '/' + grant.assignment

export function graph(d: Desk): GraphAPI {
  const path = base(d)
  return {
    scope: scope(d),
    list: (url) => readJson(records, path + url),
    profile: (url) => readJson(account, path + url),
    links: (url) => readJson(queue, path + url),
  }
}

export function useReview(d: Desk, assertion: string, at = '') {
  const path = '/assertions/' + assertion + suffix({ at })
  return useQuery({
    ...graphOptions,
    queryKey: ['object', scope(d), path],
    enabled: !!assertion,
    queryFn: async () => {
      const view = await readJson(detail, base(d) + path)
      if (
        view.assertion !== assertion ||
        view.evidence.some(
          (e) => e.history[0].operation !== e.operation || e.history[0].action !== e.action,
        )
      )
        throw new Error('Different assertion')
      return view
    },
  })
}

export function useQueue(d: Desk, filters: Filter) {
  const group = scope(d)
  const url = '/assertions' + suffix({ ...filters, waiting: filters.waiting ? 'true' : '' })
  return useQuery({
    ...graphOptions,
    queryKey: ['object', group, url],
    queryFn: () => readJson(queue, base(d) + url),
  })
}

function useRefresh(d: Desk) {
  const client = useQueryClient()
  return async () => {
    try {
      await client.refetchQueries(
        { queryKey: ['object', scope(d)], type: 'active' },
        { throwOnError: true },
      )
      return null
    } catch (e) {
      if (e instanceof Error) return e
      throw e
    }
  }
}

export function useAction(d: Desk, select: (id: string) => void): Work {
  const refresh = useRefresh(d)
  const { grant, staff } = d
  return useDecision<Instruction, Receipt>({
    storage: 'objects.assertions.' + staff.actor + '.' + grant.domain,
    schema: receipt,
    csrfToken: staff.csrfToken,
    refresh,
    refreshed: (r) => select(r.assertion),
    prepare: (input, operation) => ({
      path: base(d) + '/assertions',
      body: { ...input, operation },
      reference: operation,
    }),
    lookup: (operation) =>
      id.safeParse(operation).success
        ? {
            path: root + '/assertion-receipts/' + operation,
            matches: (value) => value.domain === grant.domain && value.operation === operation,
          }
        : null,
    matches: (value, input) =>
      value.action === input.action &&
      value.revision === input.expected + 1 &&
      (input.action === 'submit'
        ? !input.replaces || input.replaces === value.support
        : value.assertion === input.assertion && input.support === value.support),
  })
}

export function useSources(d: Desk, q: string, page: number, edition?: string) {
  const path = '/sources' + suffix({ q, page: String(page), edition })
  return useQuery({
    ...graphOptions,
    queryKey: ['object', scope(d), path],
    queryFn: () => readJson(sources, base(d) + path),
  })
}

export function useCitation(d: Desk, edition: string) {
  return useRecorded<
    z.infer<typeof delivery>,
    PublicRead & { arrival: string; assignment: string }
  >(
    d.staff,
    base(d) + '/sources/' + edition + '/read',
    delivery,
    base(d) + '/source-reads',
    'citation',
  )
}

export function useFacts(d: Desk, proof?: Result) {
  const path =
    '/source-reads/' + proof?.operation + '/facts' + suffix({ assignment: d.grant.assignment })
  return useQuery({
    ...graphOptions,
    queryKey: ['object', scope(d), path],
    enabled: proof?.field === 'table' && !!proof.content,
    queryFn: () => readJson(fact.array(), base(d) + path),
  })
}

export async function check(d: Desk, plan: Plan): Promise<Preview> {
  const result = preview.parse(
    await requestJson<unknown>(base(d) + '/assertions/preview', {
      method: 'POST',
      body: plan,
      csrfToken: d.staff.csrfToken,
    }),
  )
  if (result.position.line !== plan.line) throw new Error('Different line')
  return result
}

export function useFeedback(d: Desk) {
  const refresh = useRefresh(d)
  const { staff, grant } = d
  const api = feedbackQueries({ scope: scope(d), domain: grant.domain, read: readJson, root })
  const work = useDecision<Reply, FeedbackReceipt>({
    storage: 'objects.feedback.' + staff.actor,
    csrfToken: staff.csrfToken,
    schema: feedbackReceipt,
    refresh,
    prepare: ({ feedback, ...data }, operation) => ({
      path: base(d) + '/feedback/' + feedback,
      body: { ...data, operation, assignment: grant.assignment },
      reference: operation,
    }),
    matches: (ack, value) =>
      ack.domain === grant.domain &&
      ack.feedback === value.feedback &&
      ack.revision === value.expected + 1 &&
      ack.action === value.action,
    lookup: (operation) =>
      id.safeParse(operation).success
        ? {
            path: root + '/feedback-receipts/' + operation,
            matches: (value) =>
              value.operation === operation &&
              value.action !== 'report' &&
              value.action !== 'supplement',
          }
        : null,
  })
  return { api, work }
}
