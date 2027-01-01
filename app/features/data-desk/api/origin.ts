'use client'

import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import { readJson } from '@/lib/api/read-json'

const base = '/api/admin/v1/user-data/origins'
const source = z.object({
  delivery: z.uuid(),
  channel: z.string(),
  document: z.string(),
  evidence: z.string().nullable(),
  name: z.string(),
  digest: z.string(),
  received: z.iso.datetime({ offset: true }),
  fields: z.record(z.string(), z.string().nullable()),
  material: z.uuid().nullable(),
  version: z.number().nullable(),
  facts: z.number(),
  references: z.number(),
  reads: z.number(),
})
export type Source = z.infer<typeof source>
const review = z.object({
  case: z.uuid(),
  revision: z.number(),
  rule: z.string(),
  policy: z.string(),
  received_policy: z.string(),
  kind: z.string(),
  description: z.string().nullable(),
  normalized: z.record(z.string(), z.string()),
  reason: z.string(),
  can_supplement: z.boolean(),
  required: z.array(z.string()),
  missing: z.array(z.string()),
  incoming: source,
  prior: source.nullable(),
})
const outcome = z.enum(['new', 'correction', 'forward', 'return'])
const assessment = z.object({ review, outcome, preview: z.string().regex(/^[a-f0-9]{64}$/) })
const receipt = z.object({
  operation: z.uuid(),
  case: z.uuid(),
  revision: z.number(),
  outcome,
  handoff: z.uuid(),
  material: z.uuid().nullable(),
  version: z.number().nullable(),
  at: z.iso.datetime({ offset: true }),
})
export type Scope = { actor: string; csrf: string; id?: string; revision?: number }
type Decision = {
  reason: string
  evidence: string
  action: 'supplement' | 'return'
  additions: Record<string, string>
  revision: number
  operation: string
}
type Check = { request: Decision; assessment: z.infer<typeof assessment> }
type Problem = 'unknown' | 'storage' | 'changed' | 'invalid' | 'unavailable'

export function useOrigin({ actor, csrf, id, revision }: Scope) {
  const path = base + '/cases/' + id
  const key = 'origin-review/' + actor
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [check, setCheck] = useState<Check>()
  const [result, setResult] = useState<z.infer<typeof receipt>>()
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const query = useQuery({
    queryKey: ['origin', actor, id, revision],
    queryFn: async () => {
      const view = await readJson(review, path + '?revision=' + revision)
      if (view.case !== id || view.revision !== revision) throw new Error('Stale case')
      return view
    },
    enabled: !!id && !result && !pending,
    gcTime: 0,
    retry: false,
  })
  function settle(operation: string) {
    if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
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
  function preview(form: FormData) {
    if (!id || !revision || !query.data || pending) return
    const addition = form.get('action') === 'supplement'
    const request: Decision = {
      action: addition ? 'supplement' : 'return',
      reason: String(form.get('reason')),
      evidence: String(form.get('evidence')),
      revision,
      operation: randomUUID(),
      additions: addition
        ? Object.fromEntries(query.data.missing.map((k) => [k, String(form.get(k))]))
        : {},
    }
    return run(async () => {
      try {
        const res = assessment.parse(
          await requestJson(path + '/preview', { method: 'POST', csrfToken: csrf, body: request }),
        )
        if (res.review.case !== id || res.review.revision !== revision) throw new Error()
        setCheck({ request, assessment: res })
      } catch (e) {
        setProblem(e instanceof ApiClientError && e.status === 422 ? 'invalid' : 'changed')
      }
    })
  }
  function confirm() {
    if (!check || pending || query.isError) return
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
            body: { ...check.request, preview: check.assessment.preview },
          }),
        )
        if (
          response.operation !== operation ||
          response.case !== id ||
          response.outcome !== check.assessment.outcome
        )
          throw new Error()
        settle(operation)
        setResult(response)
      } catch (e) {
        if (
          e instanceof ApiClientError &&
          [400, 403, 409, 422].includes(e.status) &&
          e.problem.code !== 'unexpected_response'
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
        if (answer.operation !== operation) throw new Error()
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
