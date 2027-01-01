'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { z } from 'zod'
import {
  draftSchema,
  overviewSchema,
  previewSchema,
  releaseSchema,
  referencesSchema,
  type Preview,
} from '@/contracts/classification'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import { readJson } from '@/lib/api/read-json'

const base = '/api/admin/v1/user-data/classification'
const receipt = z.union([draftSchema, releaseSchema])
type Result = z.infer<typeof receipt>
type Problem =
  | 'conflict'
  | 'forbidden'
  | 'invalid'
  | 'storage'
  | 'unknown'
  | 'missing'
  | 'readFailed'

export function useOverview(actor: string, revision?: string) {
  return useQuery({
    queryKey: ['knowbase', 'user-data', 'classification', actor, revision ?? 'current'],
    queryFn: () =>
      readJson(
        overviewSchema,
        base + (revision ? '?revision=' + encodeURIComponent(revision) : ''),
      ),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

export function useReferences(actor: string, revision: number, code: string) {
  return useQuery({
    queryKey: ['knowbase', 'user-data', 'classification', actor, revision, code],
    queryFn: async () => {
      const result = await readJson(
        referencesSchema,
        base + '/nodes/' + encodeURIComponent(code) + '?revision=' + revision,
      )
      if (result.revision !== revision || result.code !== code) throw new Error()
      return result
    },
    retry: false,
  })
}

// Mount only once the authenticated overview is available. Never store the form or credentials.
export function useCommands(actor: string, csrfToken: string, close: () => void) {
  const key = 'classification.pending.' + actor
  const client = useQueryClient()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [result, setResult] = useState<Result>()
  const [review, setReview] = useState<Preview>()
  const [problem, setProblem] = useState<Problem>()
  const reset = () => {
    setReview(undefined)
    setResult(undefined)
    setProblem(undefined)
  }
  function settle(id: string) {
    setPending(null)
    if (sessionStorage.getItem(key) === id) sessionStorage.removeItem(key)
  }
  async function done(data: Result) {
    settle(data.operation)
    setResult(data)
    close()
    await client.invalidateQueries({ queryKey: ['knowbase', 'user-data'] })
  }
  async function run(job: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    reset()
    try {
      await job()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function lookup(id: string) {
    return run(async () => {
      try {
        if (!z.uuid().safeParse(id).success || (pending && id !== pending)) throw new Error()
        const data = await readJson(receipt, base + '/receipts/' + id)
        if (data.operation !== id) throw new Error()
        await done(data)
      } catch {
        setProblem('missing')
      }
    })
  }
  function preview(change: string) {
    return run(async () => {
      try {
        const data = await readJson(previewSchema, base + '/preview/' + change)
        if (data.change !== change) throw new Error()
        setReview(data)
      } catch {
        setProblem('readFailed')
      }
    })
  }
  function send(action: 'draft' | 'publish', body: Record<string, unknown>) {
    if (pending) return
    return run(async () => {
      const operation = randomUUID()
      try {
        const previous = sessionStorage.getItem(key)
        if (previous) {
          setPending(previous)
          return
        }
        sessionStorage.setItem(key, operation)
      } catch {
        setProblem('storage')
        return
      }
      setPending(operation)
      try {
        const response = await requestJson(base + '/' + action, {
          method: 'POST',
          csrfToken,
          body: { ...body, operation },
        })
        const data = (action === 'draft' ? draftSchema : releaseSchema).parse(response)
        if (data.operation !== operation || ('revision' in data && data.change !== body.change))
          throw new Error()
        await done(data)
      } catch (e) {
        if (
          e instanceof ApiClientError &&
          [400, 403, 409, 422].includes(e.status) &&
          e.problem.code !== 'unexpected_response'
        ) {
          settle(operation)
          setProblem(e.status === 409 ? 'conflict' : e.status === 403 ? 'forbidden' : 'invalid')
        } else {
          setProblem('unknown')
        }
      }
    })
  }
  return { busy, pending, result, review, problem, reset, send, preview, lookup }
}
