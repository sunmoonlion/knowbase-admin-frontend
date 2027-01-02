'use client'

import { useRef, useState, useSyncExternalStore } from 'react'
import { z } from 'zod'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { randomUUID } from '@/lib/browser/random-uuid'

export function denied(error: Error | null): boolean {
  return error instanceof AdminReadError && [401, 403, 404].includes(error.status ?? 0)
}

export type Issue = 'unknown' | 'closed' | 'invalid' | 'conflict' | 'storage' | 'missing' | 'latest'
const subscribe = () => () => {}
const onServer = () => null

type Lookup<T> = {
  path: string
  matches: (receipt: T) => boolean
}

type Options<I, T> = {
  storage: string
  schema: z.ZodType<T>
  csrfToken: string
  prepare: (input: I, operation: string) => { path: string; body: object; reference: string }
  lookup: (reference: string) => Lookup<T> | null
  matches: (receipt: T, input: I) => boolean
  refreshed?: (receipt: T) => void
  refresh: () => Promise<Error | null>
}

export type DecisionWork<I, T> = {
  busy: boolean
  issue?: Issue
  saved?: T
  outstanding: string | null
  lookup: (reference: string) => Promise<void>
  send: (request: I) => Promise<void>
  checkNumber: number
  close: () => void
}

export function useDecision<I, T>(options: Options<I, T>): DecisionWork<I, T> {
  const { storage, refresh } = options
  const previous = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return sessionStorage.getItem(storage)
      } catch {
        return null
      }
    },
    onServer,
  )
  const guard = useRef(false)
  const [checkNumber, setCheckNumber] = useState(0)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<T>()
  const [issue, setIssue] = useState<Issue>()
  const [pending, setPending] = useState<string | null>()
  const outstanding = pending === undefined ? previous : pending

  function settle(id: string): void {
    setPending(null)
    try {
      if (sessionStorage.getItem(storage) === id) sessionStorage.removeItem(storage)
    } catch {
      setIssue('storage')
    }
  }
  async function done(value: T, reference: string): Promise<void> {
    settle(reference)
    setSaved(value)
    setCheckNumber((n) => n + 1)
    const failed = await refresh()
    if (denied(failed)) {
      setIssue('closed')
      setSaved(undefined)
    } else if (failed) setIssue('latest')
    else options.refreshed?.(value)
  }
  async function lookup(operation: string): Promise<void> {
    if (guard.current || (outstanding && outstanding !== operation)) return
    const query = options.lookup(operation)
    if (!query) {
      setIssue('missing')
      return
    }
    setSaved(undefined)
    guard.current = true
    setBusy(true)
    setIssue(undefined)
    try {
      const value = await readJson(options.schema, query.path)
      if (!query.matches(value)) throw new Error('wrong receipt')
      await done(value, operation)
    } catch (error) {
      if (error instanceof AdminReadError && (error.status === 401 || error.status === 403)) {
        setSaved(undefined)
        setIssue('closed')
      } else setIssue('missing')
    } finally {
      guard.current = false
      setBusy(false)
    }
  }
  async function send(request: I): Promise<void> {
    if (guard.current || outstanding || issue === 'closed') return
    guard.current = true
    setBusy(true)
    setSaved(undefined)
    setIssue(undefined)
    const { path, body, reference } = options.prepare(request, randomUUID())
    try {
      try {
        const existing = sessionStorage.getItem(storage)
        if (existing) {
          setPending(existing)
          return
        }
        sessionStorage.setItem(storage, reference)
      } catch {
        setIssue('storage')
        return
      }
      setPending(reference)
      const response = await requestJson<unknown>(path, {
        method: 'POST',
        csrfToken: options.csrfToken,
        body,
      })
      const value = options.schema.parse(response)
      if (!options.lookup(reference)?.matches(value) || !options.matches(value, request)) {
        throw new Error('wrong operation')
      }
      await done(value, reference)
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(error.status) &&
        error.problem.code !== 'unexpected_response'
      ) {
        settle(reference)
        if (error.status === 409) {
          setCheckNumber((n) => n + 1)
          const failed = await refresh()
          setIssue(denied(failed) ? 'closed' : 'conflict')
        } else setIssue([401, 403, 404].includes(error.status) ? 'closed' : 'invalid')
      } else setIssue('unknown')
    } finally {
      guard.current = false
      setBusy(false)
    }
  }
  return {
    busy,
    issue,
    saved,
    outstanding,
    lookup,
    send,
    checkNumber,
    close: () => {
      setIssue('closed')
      setSaved(undefined)
    },
  }
}
