'use client'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { z } from 'zod'
import type { Opinion } from '@/contracts/contribution-copy'
import {
  archive,
  reviewed,
  reviewCopy,
  type State,
  type Result,
  type Review,
} from '@/contracts/contribution-review'
import { readJson } from '@/lib/api/read-json'
import { useRecorded } from '@/lib/api/use-recorded'
import type { Identity, Row } from '../model/desk'

const root = '/api/admin/v1/user-data/contributions'
type Command = Opinion & Pick<Review, 'revision' | 'submission' | 'preview'>
export type Submit = (body: Command, matches: (reply: Result) => boolean) => Promise<void>

export async function fetchAttachment(row: Review): Promise<{ content: ArrayBuffer; id: string }> {
  const file = row.disclosure.attachment
  if (!file) throw new Error('No attachment')
  const args = new URLSearchParams({ revision: String(row.revision), preview: row.preview })
  const response = await fetch(root + '/' + row.case + '/attachment?' + args, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'manual',
  })
  if (!response.ok || response.headers.get('Content-Type') !== 'application/octet-stream')
    throw new Error('not available')
  const id = z.uuid().parse(response.headers.get('X-Read-Id'))
  const content = await response.arrayBuffer()
  if (content.byteLength !== file.size) throw new Error('size')
  const hash = await crypto.subtle.digest('SHA-256', content)
  if (
    Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('') !==
    file.sha256
  )
    throw new Error('digest')

  return { content, id }
}

export function useHistory(
  actor: string,
  state: State | undefined,
  after: string | undefined,
): UseQueryResult<z.infer<typeof archive>> {
  return useQuery({
    queryKey: [root, actor, 'closed', state, after],
    enabled: !!state,
    retry: false,
    gcTime: 0,
    queryFn: () => readJson(archive, root + '?state=' + state + (after ? '&after=' + after : '')),
  })
}
export function useContributionReview(
  user: Identity,
  target?: Row,
): {
  current: UseQueryResult<Review>
  stop: boolean
  save: ReturnType<typeof useRecorded<Result, Command>>
} {
  const path = target ? root + '/' + target.id : root
  const save = useRecorded<Result, Command>(
    { actor: user.actor, csrfToken: user.csrf },
    path,
    reviewed,
    root + '/receipts',
    'contributionDecision',
  )
  const stop = !!save.receipt || !!save.pending || !!save.failure
  const current = useQuery({
    queryKey: [root, user.actor, target?.id, target?.revision],
    enabled: !!target && !stop,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const view = await readJson(reviewCopy, path + '?revision=' + target?.revision)
      if (
        view.case !== target?.id ||
        view.revision !== target.revision ||
        (target.filing && view.application !== target.filing.application)
      )
        throw new Error('stale')
      return view
    },
  })

  return { current, stop, save }
}
