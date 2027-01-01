import { useQuery } from '@tanstack/react-query'
import { directory } from '@/contracts/meanings'
import { readJson } from '@/lib/api/read-json'

export function useDefinitions(actor: string, filters: string) {
  return useQuery({
    queryKey: ['knowbase', 'user-data', 'meanings', actor, filters],
    queryFn: () =>
      readJson(directory, '/api/admin/v1/user-data/meanings' + (filters ? '?' + filters : '')),
    retry: false,
    gcTime: 0,
  })
}
