const fieldNames: Record<string, [string, string]> = {
  handoff: ['交接号', 'Handoff'],
  issuer: ['发布方', 'Issuer'],
  publication: ['原发布编号', 'Publication'],
  revision: ['来源修订', 'Source revision'],
  edition: ['版本形态', 'Edition'],
  corrects: ['被更正的修订', 'Prior revision'],
  document_type: ['资料类型', 'Document type'],
  subject: ['主体', 'Subject'],
  period_start: ['期间开始', 'Period start'],
  period_end: ['期间结束', 'Period end'],
  disclosed_on: ['披露日', 'Disclosure date'],
  market: ['市场', 'Market'],
  series: ['表种', 'Series'],
  business_date: ['业务日', 'Business date'],
  session: ['场次', 'Session'],
  object: ['对象', 'Object'],
  metric: ['指标', 'Metric'],
  observed_at: ['观测时点', 'Observation time'],
  basis: ['口径', 'Basis'],
  frequency: ['频率', 'Frequency'],
  related_kind: ['发布关系', 'Relationship'],
  related_publication: ['关联发布编号', 'Related publication'],
  related_revision: ['关联修订', 'Related revision'],
  related_edition: ['关联版本形态', 'Related edition'],
}

export function identityField(k: string, zh: boolean) {
  return Object.hasOwn(fieldNames, k) ? fieldNames[k][zh ? 0 : 1] : k
}
