import type { Choices, Comparison, Mapping } from '@/contracts/standards'

export function initial({ data, options }: { data: Comparison; options: Choices }): Mapping {
  const raw = data.field.raw
  return (
    options.revision?.current.rule ?? {
      account_revision: options.account_revision,
      account_digest: options.account_digest,
      document: data.document ?? '',
      statement: raw.statement_label ?? '',
      scope: 'consolidated',
      subject: data.subject,
      start: raw.period_end ?? '',
      until: null,
      except_on: [],
      inputs: [{ label: raw.label, unit: raw.unit ?? '' }],
      formula: 'copy',
      target: data.proposal?.code ?? '',
      precision: 6,
      reason: '',
    }
  )
}
