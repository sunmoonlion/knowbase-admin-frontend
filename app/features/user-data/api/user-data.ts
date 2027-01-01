'use client'

import { useQuery } from '@tanstack/react-query'
import { adminVocabularySchema } from '@/contracts/user-data'
import { readJson } from '@/lib/api/read-json'

const BASE = '/api/admin/v1/user-data'
const root = ['knowbase', 'user-data'] as const

export function useVocabulary() {
  return useQuery({
    queryKey: [...root, 'vocabulary'],
    queryFn: () => readJson(adminVocabularySchema, `${BASE}/vocabulary`),
  })
}
