'use client'

import { useQuery } from '@tanstack/react-query'
import { useRef, useState, useSyncExternalStore } from 'react'
import { z } from 'zod'
import { receipt, type ReceiptBody, type Result } from '@/contracts/standards'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { randomUUID } from '@/lib/browser/random-uuid'

const writes = {
  draft: 'drafts',
  trial: 'trials',
  review: 'reviews',
  release: 'releases',
  control: 'controls',
} as const
const root = '/api/admin/v1/user-data/standards/'
export type Session = { actor: string; csrfToken: string; maintainer: boolean; zh: boolean }
export function useStandard<T>(actor: string, path: string, schema: z.ZodType<T>) {
  return useQuery({
    queryKey: ['standards', actor, path],
    queryFn: () => readJson(schema, root + path),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
  })
}

export function denied(error: Error | null) {
  return error instanceof AdminReadError && [401, 403, 404].includes(error.status ?? 0)
}

type Issue = 'unknown' | 'closed' | 'invalid' | 'conflict' | 'storage' | 'missing' | 'latest'
const subscribe = () => () => {}
const onServer = () => null

function matches(value: Result, request: ReceiptBody) {
  if (value.kind !== request.kind) return false
  if (request.kind === 'control') {
    return (
      value.kind === 'control' &&
      value.action === request.data.action &&
      value.publication === request.data.publication &&
      value.expected === request.data.expected &&
      value.failure === request.data.failure &&
      value.scope === request.data.scope &&
      value.reason === request.data.reason
    )
  }
  if (value.kind === 'control') return false
  if (request.kind === 'draft')
    return (
      value.kind === 'draft' &&
      value.row === request.data.row &&
      value.base === request.data.base &&
      value.table_digest === request.data.table_digest &&
      value.rule.target === request.data.rule.target &&
      JSON.stringify(value.meaning) === JSON.stringify(request.data.meaning) &&
      value.version === request.data.version + 1 &&
      (!request.data.draft || value.draft === request.data.draft)
    )
  if (
    value.digest !== request.data.digest ||
    value.draft !== request.data.draft ||
    value.version !== request.data.version
  )
    return false
  if (request.kind === 'trial') return value.kind === 'trial'
  if (value.kind !== 'review' && value.kind !== 'release') return false
  if (
    value.trial !== request.data.trial ||
    value.scope !== request.data.scope ||
    value.reason !== request.data.reason ||
    value.base !== request.data.base
  )
    return false
  return request.kind === 'review'
    ? value.kind === 'review' && value.accept === request.data.accept
    : value.kind === 'release' && value.review === request.data.review
}

function target(value: Result) {
  return value.kind === 'control' ? 'publication.' + value.publication : value.row
}

export function useStandardWork(
  session: Session,
  key: string,
  refresh: () => Promise<Error | null>,
) {
  const storage = 'standard.work.' + session.actor + '.' + key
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
  const [saved, setSaved] = useState<Result>()
  const [loaded, setLoaded] = useState('')
  const [issue, setIssue] = useState<Issue>()
  const [pending, setPending] = useState<string | null>()
  const outstanding = pending === undefined ? previous : pending

  function settle(id: string) {
    setPending(null)
    try {
      if (sessionStorage.getItem(storage) === id) sessionStorage.removeItem(storage)
    } catch {
      setIssue('storage')
    }
  }
  async function done(value: Result) {
    settle(value.operation)
    setSaved(value)
    setCheckNumber((n) => n + 1)
    const failed = await refresh()
    if (denied(failed)) {
      setIssue('closed')
      setSaved(undefined)
    } else if (failed) setIssue('latest')
    else if (value.kind === 'draft') setLoaded(value.operation)
  }
  async function lookup(operation: string) {
    if (guard.current || (outstanding && outstanding !== operation)) return
    if (!z.uuid().safeParse(operation).success) {
      setIssue('missing')
      return
    }
    setSaved(undefined)
    guard.current = true
    setBusy(true)
    setIssue(undefined)
    try {
      const value = await readJson(receipt, root + 'receipts/' + operation)
      if (value.operation !== operation || target(value) !== key) throw new Error('wrong receipt')
      await done(value)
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
  async function send(request: ReceiptBody) {
    if (guard.current || outstanding || issue === 'closed') return
    guard.current = true
    setBusy(true)
    setSaved(undefined)
    setIssue(undefined)
    const operation = randomUUID()
    try {
      try {
        const existing = sessionStorage.getItem(storage)
        if (existing) {
          setPending(existing)
          return
        }
        sessionStorage.setItem(storage, operation)
      } catch {
        setIssue('storage')
        return
      }
      setPending(operation)
      const response = await requestJson<unknown>(root + writes[request.kind], {
        method: 'POST',
        csrfToken: session.csrfToken,
        body: { ...request.data, operation },
      })
      const value = receipt.parse(response)
      if (value.operation !== operation || target(value) !== key || !matches(value, request)) {
        throw new Error('wrong operation')
      }
      await done(value)
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(error.status) &&
        error.problem.code !== 'unexpected_response'
      ) {
        settle(operation)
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
    loaded,
    checkNumber,
    actor: session.actor,
    close: () => {
      setIssue('closed')
      setSaved(undefined)
    },
  }
}
export type Work = ReturnType<typeof useStandardWork>
