'use client'

import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { problemLabel, sourceProblem } from '../model/desk'
import { ReadingDecision } from './reading-decision'
import { readJson } from '@/lib/api/read-json'

const assessment = z.object({
  check: z.string(),
  period_end: z.iso.date(),
  consolidation: z.string(),
  passed: z.boolean().nullable(),
  diff: z.string().nullable(),
  missing: z.array(z.string()),
  issues: z.array(z.string()),
  rows: z.record(z.string(), z.array(z.number().int().positive())),
})
const evidence = z.object({
  checks: z.array(assessment),
  evidence: z.array(
    z.object({
      code: z.string(),
      value: z.string(),
      currency: z.string(),
      rule: z.string(),
      row: z.number().int(),
      label: z.string(),
      raw: z.string().nullable(),
      unit: z.string(),
      source_currency: z.string(),
      page: z.number().nullable(),
      line: z.number().nullable(),
    }),
  ),
})

const record = evidence.extend({
  fields: z.array(z.string().min(1)).nonempty(),
  snapshot: z.string().regex(/^[0-9a-f]{64}$/),
  demands: z.array(z.uuid()),
  candidate: evidence
    .extend({
      operation: z.uuid(),
      rendition: z.number().int().positive(),
      rule: z.string(),
      verified: z.boolean(),
    })
    .nullable(),
  case: z.uuid(),
  revision: z.number().int(),
  origin: z.string(),
  version: z.number().int(),
  kind: z.enum(['text', 'pages', 'table']),
  rule: z.string(),
  rendition: z.number().int(),
  public: z.boolean(),
  failed: z.boolean(),
  retryable: z.boolean(),
  batch: z.uuid().nullable(),
  upload_item: z.uuid().nullable(),
  return_to: z.enum(['upload', 'knowfeed']).nullable(),
  returned: z
    .strictObject({
      operation: z.uuid(),
      problem: sourceProblem,
      field: z.string(),
      location: z.string(),
      reason: z.string(),
      reply: z.uuid().nullable(),
      answer: z.string().nullable(),
    })
    .nullable(),
  operation: z.uuid().nullable(),
  handoff: z.uuid().nullable(),
})
type Props = { csrf: string; actor: string; id: string; revision: number; zh: boolean }

export function QualityPanel({ csrf, actor, id, revision, zh }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const query = useQuery({
    queryKey: ['reading-quality', actor, id, revision],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const data = await readJson(
        record,
        '/api/admin/v1/user-data/quality/cases/' + id + '?revision=' + revision,
      )
      if (
        data.case !== id ||
        data.revision !== revision ||
        (data.retryable &&
          (!data.failed || data.candidate || (data.returned && !data.returned.reply))) ||
        (data.return_to && (!data.operation || data.returned || data.candidate)) ||
        (data.return_to === 'upload' &&
          (!data.batch || !data.upload_item || data.origin !== 'upload' || data.handoff)) ||
        (data.return_to === 'knowfeed' &&
          (!data.handoff || !['collected', 'disclosure'].includes(data.origin))) ||
        (data.candidate &&
          (data.candidate.rendition <= data.rendition ||
            data.candidate.operation === data.operation)) ||
        (!data.public &&
          [data, data.candidate].some((e) => e && (e.checks.length || e.evidence.length)))
      )
        throw new Error('Case mismatch')
      return data
    },
  })
  if (query.isFetching) return <p role="status">{t('正在复核领办权限…', 'Checking assignment…')}</p>
  if (!query.isSuccess)
    return (
      <p role="alert">
        {t('无法核对该项，请确认当前分派。', 'Unable to verify this assignment.')}{' '}
        <button className="min-h-10 underline" onClick={() => void query.refetch()}>
          {t('重查质检', 'Check again')}
        </button>
      </p>
    )
  const item = query.data
  const names: Record<string, string> = {
    disclosure: '公开披露',
    upload: '本人上传',
    collected: '采集来件',
    text: '正文',
    table: '表格',
    pages: '按页文字',
    currency: '币种不一致或缺失',
    scope: '合并范围不符',
    unit: '单位缺失或不符',
    period: '时点不符',
    source: '缺原值',
    assets_equal_liabilities_plus_equity: '资产总计与负债、权益之和',
    assets_equal_liabilities_and_equity: '资产总计与负债和所有者权益总计',
    consolidated: '合并',
    parent: '母公司',
  }
  const name = (k: string) => (zh ? (names[k] ?? k) : k.replaceAll('_', ' '))
  const show = (source: z.infer<typeof evidence>) => (
    <>
      {source.checks.map((c) => (
        <div
          className="space-y-1 border-t pt-2"
          key={[c.check, c.period_end, c.consolidation].join('/')}
        >
          <h4>
            {c.period_end} · {name(c.consolidation)} · {name(c.check)}
          </h4>
          <p>
            {c.passed === null
              ? t('未能核验', 'Unverified')
              : c.passed
                ? t('通过', 'Passed')
                : t('不平衡', 'Failed')}
            {c.diff !== null && ' · ' + t('差额', 'Difference') + ' ' + c.diff}
          </p>
          {c.missing.length > 0 && (
            <p>
              {t('缺少字段', 'Missing fields')} {c.missing.join(' / ')}
            </p>
          )}
          {c.issues.length > 0 && <p>{c.issues.map(name).join(' / ')}</p>}
          <p>
            {Object.entries(c.rows)
              .map(
                ([code, rows]) =>
                  code + ' · ' + t('原样序号', 'Source rows') + ' ' + rows.join(', '),
              )
              .join(' / ')}
          </p>
        </div>
      ))}
      {source.evidence.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2">
            {t('核对原值与标准值', 'Compare source and standard values')}
          </summary>
          {source.evidence.map((e) => (
            <div key={e.code + '/' + e.row} className="space-y-1 border-t py-2">
              <p>
                #{e.row} · {e.label} · {e.raw ?? t('缺值', 'Missing')} {e.source_currency} {e.unit}
              </p>
              <p>
                {e.code} · {e.value} {e.currency} · {e.rule}
              </p>
              <p>
                {e.page && t('页码 ', 'Page ') + e.page} {e.line && t('行号 ', 'Line ') + e.line}
              </p>
            </div>
          ))}
        </details>
      )}
    </>
  )
  return (
    <section
      aria-label={t('读法质检依据', 'Reading checks')}
      className="space-y-3 rounded-md border p-3 text-sm wrap-anywhere"
    >
      <h3 className="font-semibold">
        {name(item.origin)} · {t('内容版本', 'Version')} {item.version} · {name(item.kind)} v
        {item.rendition}
      </h3>
      <p>
        {t('加工规则', 'Processor')} {item.rule}
      </p>
      {item.operation && (
        <p>
          {t('加工操作号', 'Reading operation')} {item.operation}
        </p>
      )}
      {item.batch && item.upload_item && (
        <p>
          {t('上传批次', 'Upload batch')} {item.batch} · {t('文件项', 'File item')}{' '}
          {item.upload_item}
        </p>
      )}
      {item.returned && (
        <div className="space-y-1 rounded-md border p-3">
          <p>
            {t('退回决定号', 'Return ID')} {item.returned.operation}
          </p>
          <p>
            {problemLabel(item.returned.problem, zh)} · {item.returned.field} ·{' '}
            {item.returned.location}
          </p>
          <p>{item.returned.reason}</p>
          {item.returned.reply ? (
            <>
              <p>
                {t('补件号', 'Supplement ID')} {item.returned.reply}
              </p>
              <p>{item.returned.answer}</p>
            </>
          ) : (
            <p>
              {item.batch
                ? t('等待本人补件。', 'Waiting for the owner.')
                : t(
                    '等待供给岗核对原尝试。',
                    'Waiting for the supply team to check the original attempt.',
                  )}
            </p>
          )}
        </div>
      )}
      {item.handoff && (
        <p>
          {t('交接号', 'Handoff')} {item.handoff}
        </p>
      )}
      {item.failed && (
        <p>{t('此项加工失败，须核对原尝试。', 'Reading failed. Check the original attempt.')}</p>
      )}
      {!item.public ? (
        <p>
          {t(
            '领办不授予私有原文或数值的查阅权。',
            'Private content and figures require separate access.',
          )}
        </p>
      ) : (
        !item.failed &&
        !item.checks.length && <p>{t('原检查缺少核验依据。', 'Original checks lack evidence.')}</p>
      )}
      {item.demands.length > 0 && (
        <p>
          {t('受影响的需求', 'Affected requests')} {item.demands.join(' · ')}
        </p>
      )}
      {show(item)}
      {item.candidate && (
        <div className="space-y-2 border-t pt-3">
          <h4 className="font-semibold">
            {t('候选读法', 'Candidate reading')} v{item.candidate.rendition} · {item.candidate.rule}
          </h4>
          <p>
            {t('加工操作号', 'Reading operation')} {item.candidate.operation}
          </p>
          {show(item.candidate)}
          <p>
            {item.candidate.verified
              ? t('必要检查已通过', 'Required checks passed')
              : t('候选读法未通过必要检查。', 'The candidate did not pass the required checks.')}
          </p>
        </div>
      )}
      {item.operation && (item.retryable || item.candidate?.verified || item.return_to) && (
        <ReadingDecision
          actor={actor}
          zh={zh}
          target={{ ...item, operation: item.operation, csrf }}
        />
      )}
      {item.failed && !item.retryable && !item.candidate && !item.returned && (
        <p>
          {t(
            '该失败项当前不可补做，请核对原授权及最新尝试。',
            'Check the current permission and last attempt before retrying.',
          )}
        </p>
      )}
      {!item.retryable && (
        <button className="min-h-10 underline" onClick={() => void query.refetch()}>
          {t('重查质检', 'Check again')}
        </button>
      )}
    </section>
  )
}
