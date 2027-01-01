'use client'

import { useRef, useState } from 'react'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import { AdminReadError, readJson } from '@/lib/api/read-json'

export type GovernanceSession = { actor: string; csrfToken: string }
type Failure = 'denied' | 'invalid' | 'changed' | 'unavailable' | 'unknown' | 'storage'

export function denied(error: unknown): boolean {
  return (
    (error instanceof ApiClientError || error instanceof AdminReadError) &&
    (error.status === 401 || error.status === 403)
  )
}

// Keep only the operation number. Clear it only for a confirmed receipt or explicit rejection.
export function useRecorded<T extends { operation: string }, B extends object>(
  session: GovernanceSession,
  path: string,
  schema: z.ZodType<T>,
  receiptPath = path,
  query = 'operation',
): {
  pending: string | null
  busy: boolean
  receipt?: T
  failure?: Failure
  lookup: (id: string) => Promise<void>
  send: (body: B, matches: (value: T) => boolean) => Promise<void>
} {
  const key = receiptPath + '.pending.' + session.actor
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [receipt, setReceipt] = useState<T>()
  const [failure, setFailure] = useState<Failure>()
  const [busy, setBusy] = useState(false)
  const guard = useRef(false)

  function clear(id: string): void {
    if (sessionStorage.getItem(key) === id) sessionStorage.removeItem(key)
    setPending(null)
  }
  async function run(
    id: string,
    write?: { body: B; matches: (value: T) => boolean },
  ): Promise<void> {
    if (guard.current || failure === 'denied' || (pending && (write || id !== pending))) return
    if (!z.uuid().safeParse(id).success) {
      setFailure('invalid')
      return
    }
    guard.current = true
    setBusy(true)
    setFailure(undefined)
    setReceipt(undefined)
    try {
      if (write) {
        try {
          const existing = sessionStorage.getItem(key)
          if (existing) {
            setPending(existing)
            return
          }
          sessionStorage.setItem(key, id)
        } catch {
          setFailure('storage')
          return
        }
        setPending(id)
      }
      const reply = write
        ? schema.parse(
            await requestJson(path, {
              method: 'POST',
              csrfToken: session.csrfToken,
              body: { ...write.body, operation: id },
            }),
          )
        : await readJson(schema, receiptPath + '/' + id)
      if (reply.operation !== id || (write && !write.matches(reply)))
        throw new Error('receipt mismatch')
      setReceipt(reply)
      clear(id)
      const url = new URL(window.location.href)
      url.searchParams.set(query, id)
      window.history.replaceState(null, '', url)
    } catch (error) {
      if (denied(error)) {
        if (
          write &&
          error instanceof ApiClientError &&
          error.problem.code !== 'unexpected_response'
        )
          clear(id)
        setFailure('denied')
      } else if (!write && !pending && error instanceof AdminReadError && error.status === 404) {
        setFailure('invalid')
      } else if (
        error instanceof ApiClientError &&
        [400, 404, 409, 422].includes(error.status) &&
        error.problem.code !== 'unexpected_response'
      ) {
        clear(id)
        setFailure(error.status === 409 ? 'changed' : 'invalid')
      } else setFailure(write || pending ? 'unknown' : 'unavailable')
      return
    } finally {
      guard.current = false
      setBusy(false)
    }
  }
  return {
    pending,
    busy,
    receipt,
    failure,
    lookup: (id: string) => run(id),
    send: (body: B, matches: (value: T) => boolean) => run(randomUUID(), { body, matches }),
  }
}
