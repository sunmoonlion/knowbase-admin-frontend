// 用户资料管理的状态与算法：不取数、不渲染。
import type { AdminVocabulary } from '@/contracts/user-data'

export function share(used: number, quota: number) {
  return quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0
}

// 描述的分布：按词表版本分，当前版本的在前；旧版本的不参与解析，要用户重新确认
export function byVersion(data: AdminVocabulary) {
  const groups = new Map<
    string,
    { version: number | null; total: number; rows: AdminVocabulary['descriptions'] }
  >()
  for (const row of data.descriptions) {
    const key = String(row.vocab_version)
    const group = groups.get(key) ?? { version: row.vocab_version, total: 0, rows: [] }
    group.total += row.count
    group.rows.push(row)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => (b.version ?? -1) - (a.version ?? -1))
}

export function typeName(data: AdminVocabulary, docType: string | null) {
  return docType ? (data.vocabulary.doc_types[docType]?.name ?? docType) : null
}
