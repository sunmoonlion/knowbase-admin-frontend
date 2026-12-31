'use client'

import { useRef, useState, useSyncExternalStore } from 'react'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'

const purpose = z.enum(['web', 'evidence'])
const action = z.enum(['retry', 'verify'])
const at = z.iso.datetime({ offset: true })
const receipt = z.object({
  operation: z.uuid(),
  case: z.uuid(),
  job: z.uuid(),
  at,
  action,
  generation: z.number().int().nonnegative(),
  reading: z.uuid(),
  purpose,
})
const item = z.object({
  job: z.uuid(),
  purpose: purpose.nullable(),
  status: z.string(),
  queued: at,
  updated: at,
  material: z.uuid().nullable(),
  reading: z.uuid().nullable(),
  version: z.number().nullable(),
  edition: z.number().nullable(),
  rule: z.string().nullable(),
  step: z.number(),
  generation: z.number(),
  progress: z.string().nullable(),
  failure: z.string().nullable(),
  available: z.boolean(),
  case: z.uuid().nullable(),
  revision: z.number().nullable(),
  assigned: z.boolean(),
  mine: z.boolean(),
  action: action.nullable(),
  snapshot: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
})
export type Entry = z.infer<typeof item>
const page = z.object({ items: z.array(item), more: z.boolean() })
const base = '/api/knowledge/'
export async function loadIndexes(filter: string) {
  return page.parse(await requestJson(base + 'reading-indexes?' + filter))
}
export async function checkService() {
  return z
    .object({
      enabled: z.boolean(),
      reachable: z.boolean(),
      has_default_embedding: z.boolean(),
      ready: z.boolean(),
    })
    .parse(await requestJson(base + 'ragflow/config-check'))
}

const subscribe = () => () => {}
const server = () => null
type Issue = 'unknown' | 'storage' | 'denied' | 'invalid' | 'stale'
export function useIndexDecision(actor: string, csrf: string, refresh: () => Promise<unknown>) {
  const key = 'index.decision.' + actor
  const existing = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return sessionStorage.getItem(key)
      } catch {
        return null
      }
    },
    server,
  )
  const [pending, setPending] = useState<string | null>()
  const outstanding = pending === undefined ? existing : pending
  const [saved, setSaved] = useState<z.infer<typeof receipt>>()
  const [issue, setIssue] = useState<Issue>()
  const [busy, setBusy] = useState(false)
  const guard = useRef(false)

  function clear(operation: string) {
    setPending(null)
    try {
      if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
    } catch {}
  }
  async function submit(raw: string, row?: Entry) {
    if (guard.current || (outstanding && (row || outstanding !== raw))) return
    const reason = raw.trim()
    if (
      row
        ? !row.case || !row.action || !row.snapshot || !row.mine || !reason || reason.length > 240
        : !z.uuid().safeParse(reason).success
    ) {
      setIssue('invalid')
      return
    }
    const operation = row ? randomUUID() : reason
    guard.current = true
    setBusy(true)
    setIssue(undefined)
    try {
      if (row) {
        try {
          const previous = sessionStorage.getItem(key)
          if (previous) {
            setPending(previous)
            return
          }
          sessionStorage.setItem(key, operation)
        } catch {
          setIssue('storage')
          return
        }
        setPending(operation)
      }
      const response = row
        ? await requestJson(base + 'index-cases/' + row.case, {
            method: 'POST',
            csrfToken: csrf,
            body: {
              job: row.job,
              snapshot: row.snapshot,
              revision: row.revision,
              action: row.action,
              operation,
              reason,
            },
          })
        : await requestJson(base + 'index-receipts/' + operation)
      const value = receipt.parse(response)
      if (
        value.operation !== operation ||
        (row &&
          (value.case !== row.case ||
            value.job !== row.job ||
            value.reading !== row.reading ||
            value.purpose !== row.purpose ||
            value.action !== row.action ||
            value.generation !== row.generation + Number(row.action === 'retry')))
      )
        throw new Error('Mismatched receipt')
      setSaved(value)
      clear(operation)
      await refresh()
    } catch (error) {
      const rejected =
        error instanceof ApiClientError && error.problem.code !== 'unexpected_response'
      if (rejected && [401, 403].includes(error.status)) setSaved(undefined)
      if (row && rejected && [400, 401, 403, 404, 409, 422].includes(error.status)) {
        clear(operation)
        setIssue(error.status === 409 ? 'stale' : 'denied')
        await refresh()
      } else setIssue('unknown')
    } finally {
      guard.current = false
      setBusy(false)
    }
  }
  return { issue, saved, outstanding, busy, submit }
}
