'use client'

import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { receipt, type ReceiptBody, type Result } from '@/contracts/standards'
import { useDecision, type DecisionWork } from '@/lib/api/use-decision'
import { readJson } from '@/lib/api/read-json'
export { denied } from '@/lib/api/use-decision'

const writes = {
  draft: 'drafts',
  trial: 'trials',
  review: 'reviews',
  release: 'releases',
  control: 'controls',
} as const
const root = '/api/admin/v1/user-data/standards/'
export type Session = { actor: string; csrfToken: string; maintainer: boolean; zh: boolean }
export function useStandard<T>(
  actor: string,
  path: string,
  schema: z.ZodType<T>,
): UseQueryResult<T> {
  return useQuery({
    queryKey: ['standards', actor, path],
    queryFn: () => readJson(schema, root + path),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
  })
}

function matches(value: Result, request: ReceiptBody): boolean {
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

function target(value: Result): string {
  return value.kind === 'control' ? 'publication.' + value.publication : value.row
}

export function useStandardWork(
  session: Session,
  key: string,
  refresh: () => Promise<Error | null>,
): Work {
  const storage = 'standard.work.' + session.actor + '.' + key
  const [loaded, setLoaded] = useState('')
  const work = useDecision<ReceiptBody, Result>({
    refreshed: (value) => {
      if (value.kind === 'draft') setLoaded(value.operation)
    },
    storage,
    refresh,
    csrfToken: session.csrfToken,
    schema: receipt,
    matches,
    prepare: (request, operation) => ({
      path: root + writes[request.kind],
      body: { ...request.data, operation },
      reference: operation,
    }),
    lookup: (operation) =>
      z.uuid().safeParse(operation).success
        ? {
            path: root + 'receipts/' + operation,
            matches: (value) => value.operation === operation && target(value) === key,
          }
        : null,
  })
  return { ...work, actor: session.actor, loaded }
}
export type Work = DecisionWork<ReceiptBody, Result> & { actor: string; loaded: string }
