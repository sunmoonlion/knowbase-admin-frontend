'use client'

import { useQuery } from '@tanstack/react-query'
import { delivery, type PublicRead } from '@/contracts/governed-editions'
import { z } from 'zod'
import type { Actor } from '@/contracts/access-review'
import {
  comparison,
  detail,
  options,
  page,
  receipt,
  type Receipt,
} from '@/contracts/governed-editions'
import { requestJson } from '@/lib/api/client'
import { readJson } from '@/lib/api/read-json'
import { useRecorded } from '@/lib/api/use-recorded'

const base = '/api/admin/v1/user-data/records'
const fresh = { retry: false, gcTime: 0 }
export type Terms = Record<string, unknown>
export type Edit = {
  revision: number
  selection: { revision: number; service_industries: string[]; specialties: string[] }
}
type Confirm = Edit & { signature: string; reason: string }
const post = (user: Actor, path: string, body: object) =>
  requestJson<unknown>(base + path, { method: 'POST', body, csrfToken: user.csrf })

export function useRecords(user: Actor, query: Terms, key: string | null) {
  const save = useRecorded<Receipt, Confirm>(
    { actor: user.actor, csrfToken: user.csrf },
    base + '/' + key + '/classification',
    receipt,
    base + '/receipts',
  )
  const prefix = [base, user.actor]
  const catalog = useQuery({
    ...fresh,
    queryKey: [...prefix, 'options'],
    queryFn: () => readJson(options, base + '/options'),
  })
  const rows = useQuery({
    ...fresh,
    queryKey: [...prefix, 'list', query, save.receipt?.operation],
    queryFn: async () => page.parse(await post(user, '/search', query)),
    enabled: catalog.isSuccess && !key,
  })
  const entry = useQuery({
    ...fresh,
    queryKey: [...prefix, key, save.receipt?.operation],
    queryFn: async () => {
      const id = z.uuid().parse(key)
      const result = await readJson(detail, base + '/' + id)
      if (result.record.edition !== id) throw new Error('Wrong edition')
      return result
    },
    enabled: !!key,
    refetchInterval: 15000,
  })
  return { catalog, rows, entry, save }
}

export function useComparison(user: Actor, key: string, edit: Edit | null) {
  return useQuery({
    ...fresh,
    queryKey: [base, user.actor, key, 'preview', edit],
    queryFn: async () => {
      if (!edit) throw new Error('Missing selection')
      return comparison.parse(await post(user, '/' + key + '/classification/preview', edit))
    },
    enabled: !!edit,
  })
}

export type Save = ReturnType<typeof useRecords>['save']

export function usePublicReading(user: Actor, key: string) {
  return useRecorded<z.infer<typeof delivery>, PublicRead>(
    { actor: user.actor, csrfToken: user.csrf },
    base + '/' + key + '/read',
    delivery,
    base + '/reads',
    'read',
  )
}
