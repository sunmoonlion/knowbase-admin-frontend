'use client'

import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'

export type Scope = { actor: string; csrf: string; id?: string; revision?: number }
export type Problem = 'unknown' | 'storage' | 'changed' | 'invalid' | 'unavailable'

type Key = { case: string; revision: number }
type Request = { operation: string; revision: number }
type CaseReceipt = Key & { operation: string }
export type Contract<
  V extends Key,
  D extends Request,
  P extends { preview: string },
  R extends CaseReceipt,
> = {
  topic: 'origin' | 'member'
  review: z.ZodType<V>
  assessment: z.ZodType<P>
  receipt: z.ZodType<R>
  matches: (proposal: D, assessment: P, review: V, offset: number) => boolean
  accepts: (assessment: P, receipt: R, review: V, proposal: D) => boolean
  decision?: (assessment: P) => { confirm: boolean }
}

export function useReview<
  V extends Key,
  D extends Request,
  P extends { preview: string },
  R extends CaseReceipt,
>({ actor, csrf, id, revision }: Scope, contract: Contract<V, D, P, R>, sheet?: number) {
  const { topic, review, assessment, receipt } = contract
  const base = '/api/admin/v1/user-data/' + topic + 's'
  const path = base + '/cases/' + id
  const key = topic + '-review/' + actor
  type Check = { request: D; assessment: P }
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [check, setCheck] = useState<Check>()
  const [result, setResult] = useState<R>()
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const query = useQuery({
    queryKey: [topic, actor, id, revision, ...(sheet === undefined ? [] : [sheet])],
    queryFn: async () => {
      const view = await readJson(
        review,
        path + '?revision=' + revision + (sheet === undefined ? '' : '&sheet=' + sheet),
      )
      if (view.case !== id || view.revision !== revision) throw new Error('Stale case')
      return view
    },
    enabled: !!id && !result && !pending && problem !== 'changed',
    gcTime: 0,
    retry: false,
  })
  function settle(operation: string) {
    try {
      if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
    } catch {
      // The server response remains valid even if browser storage was cleared.
      setProblem('storage')
    }
    setPending(null)
  }
  async function run(fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setProblem(undefined)
    try {
      await fn()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function preview(request: D, offset = 0) {
    const view = query.data
    if (
      !id ||
      !revision ||
      !view ||
      query.isError ||
      pending ||
      result ||
      revision !== request.revision
    )
      return
    return run(async () => {
      try {
        const res = assessment.parse(
          await requestJson(path + '/preview' + (offset ? '?offset=' + offset : ''), {
            method: 'POST',
            csrfToken: csrf,
            body: request,
          }),
        )
        if (
          !contract.matches(request, res, view, offset) ||
          (check && res.preview !== check.assessment.preview)
        )
          throw new Error()
        setCheck({ request, assessment: res })
      } catch (e) {
        setCheck(undefined)
        setProblem(e instanceof ApiClientError && e.status === 422 ? 'invalid' : 'changed')
      }
    })
  }
  function confirm() {
    const view = query.data
    if (!check || pending || result || !view || query.isError) return
    return run(async () => {
      const operation = check.request.operation
      try {
        const old = sessionStorage.getItem(key)
        if (old) {
          setPending(old)
          return
        }
        sessionStorage.setItem(key, operation)
      } catch {
        setProblem('storage')
        return
      }
      setPending(operation)
      setCheck(undefined)
      try {
        const response = receipt.parse(
          await requestJson(path + '/decide', {
            method: 'POST',
            csrfToken: csrf,
            body: {
              ...check.request,
              ...contract.decision?.(check.assessment),
              preview: check.assessment.preview,
            },
          }),
        )
        if (
          response.operation !== operation ||
          response.case !== id ||
          response.revision !== check.request.revision + 1 ||
          !contract.accepts(check.assessment, response, view, check.request)
        )
          throw new Error()
        settle(operation)
        setResult(response)
      } catch (e) {
        if (
          e instanceof ApiClientError &&
          [400, 403, 409, 422].includes(e.status) &&
          !['unexpected_response', 'operation_conflict'].includes(e.problem.code)
        ) {
          settle(operation)
          setProblem('changed')
        } else setProblem('unknown')
      }
    })
  }
  function lookup(operation: string) {
    return run(async () => {
      try {
        if (!z.uuid().safeParse(operation).success || (pending && operation !== pending))
          throw new Error()
        const answer = await readJson(receipt, base + '/receipts/' + operation)
        if (answer.operation !== operation || (id && !pending && id !== answer.case))
          throw new Error()
        settle(operation)
        setResult(answer)
      } catch {
        setProblem('unavailable')
      }
    })
  }
  return {
    query,
    preview,
    confirm,
    lookup,
    pending,
    problem,
    busy,
    result,
    check,
    edit: () => setCheck(undefined),
  }
}
