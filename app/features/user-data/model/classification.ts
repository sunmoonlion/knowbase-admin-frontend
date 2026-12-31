import type { CatalogNode, Edit, Overview } from '@/contracts/classification'

export function catalog(data: Overview) {
  const nodes: CatalogNode[] = [
    ...data.definition.industries.map((row) => ({ ...row, kind: 'industry' as const })),
    ...data.definition.specialties.map((row) => ({ ...row, kind: 'specialty' as const })),
  ]
  const byCode = new Map(nodes.map((n) => [n.code, n]))
  function path(node: CatalogNode) {
    const labels = [node.label]
    const seen = new Set([node.code])
    let ref = node.parent ?? (node.kind === 'specialty' ? node.industry : null)
    while (ref && !seen.has(ref)) {
      seen.add(ref)
      const parent = byCode.get(ref)
      if (!parent) break
      labels.unshift(parent.label)
      ref = parent.parent ?? (parent.kind === 'specialty' ? parent.industry : null)
    }
    return labels.join(' / ')
  }
  const global = data.rights.find((r) => r.industry === '*')
  const right = (code: string) => global ?? data.rights.find((r) => r.industry === code)
  return { nodes, byCode, path, global, right }
}
export type Directory = ReturnType<typeof catalog>
export function create(industry?: string, parent: string | null = null): Edit {
  const fields = { code: '', label: '', active: true, parent, meaning: '', boundary: '' }
  return {
    version: 0,
    place_before: null,
    node: industry
      ? { ...fields, kind: 'specialty', industry }
      : { ...fields, kind: 'industry', mappings: [] },
  }
}
