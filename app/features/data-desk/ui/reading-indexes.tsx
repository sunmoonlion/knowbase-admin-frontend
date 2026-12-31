'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { checkService, loadIndexes, useIndexDecision, type Entry } from '../api/reading-indexes'

const button =
  'min-h-10 rounded-md border bg-background px-3 text-sm hover:bg-muted disabled:opacity-50'
const input = 'min-h-10 min-w-0 rounded-md border bg-background px-3 text-sm'
const issues = {
  unknown: [
    '暂未查到确定回执，请保留原操作号继续查回。',
    'Keep the operation ID and check its receipt again.',
  ],
  storage: ['无法保留操作号，未提交。', 'Unable to save the operation ID. Nothing was sent.'],
  denied: ['请重新核对岗位、领办和原授权。', 'Check your role, assignment and authorization.'],
  invalid: ['请核对操作号或填写本次处理理由。', 'Check the operation ID or enter a reason.'],
  stale: ['事项已有变化，请核对最新进展。', 'This case changed. Review the latest progress.'],
}
const labels: Record<string, [string, string]> = {
  accepted: ['排队中', 'Queued'],
  running: ['办理中', 'In progress'],
  succeeded: ['索引完成', 'Indexed'],
  paused: ['等待服务配置', 'Awaiting configuration'],
  reconciliation_required: ['结果待核', 'Needs verification'],
  failed: ['处理失败', 'Failed'],
  external_api_error: ['服务未能完成请求', 'Service request failed'],
  ragflow_parse_failed: ['解析失败', 'Parsing failed'],
  ragflow_parse_cancelled: ['解析已取消', 'Parsing cancelled'],
  ragflow_config_error: ['取证模型配置缺失', 'Missing embedding configuration'],
  index_unavailable: ['索引服务未启用', 'Index service unavailable'],
  index_source_changed: ['正文或授权已变化', 'Text or authorization changed'],
  ingestion_binding_changed: ['目标配置已变化', 'Index destination changed'],
  ingestion_dataset_denied: ['目标库未获授权', 'Dataset not authorized'],
  parse_unobserved: ['解析超时，尚未确认结果', 'Parse timed out. Result unconfirmed.'],
  provider_outcome_unknown: ['尚未取得服务回执', 'Provider receipt unavailable'],
  delivery_unobserved: ['未收到任务确认', 'Delivery not acknowledged'],
  prior_unverified: ['原任务依据待核', 'Original authority unverified'],
  RUNNING: ['解析中', 'Parsing'],
  SCHEDULE: ['已排入解析队列', 'Scheduled'],
  UNSTART: ['等待解析', 'Awaiting parsing'],
}
function scope(purpose: Entry['purpose'], zh: boolean) {
  if (purpose === 'web') return zh ? '网页全文' : 'Web search'
  if (purpose === 'evidence') return zh ? '模型取证' : 'Evidence retrieval'
  return zh ? '历史索引' : 'Earlier index'
}

export function Diagnostics({ zh }: { zh: boolean }) {
  const check = useQuery({
    queryKey: ['evidence-diagnostics'],
    queryFn: checkService,
    enabled: false,
    retry: false,
    gcTime: 0,
  })
  const info = check.data
  return (
    <section className="space-y-4">
      <button className={button} disabled={check.isFetching} onClick={() => void check.refetch()}>
        {zh ? '检查取证服务配置' : 'Check evidence service'}
      </button>
      {check.isError ? (
        <p role="alert">{zh ? '暂时无法检查。' : 'Check unavailable.'}</p>
      ) : (
        info && (
          <p role="status">
            {
              (info.ready
                ? ['配置可用', 'Configured']
                : !info.enabled
                  ? ['服务未启用', 'Disabled']
                  : !info.reachable
                    ? ['服务无法访问', 'Unreachable']
                    : ['未配置默认向量模型', 'No default embedding model'])[zh ? 0 : 1]
            }
          </p>
        )
      )}
    </section>
  )
}

type Props = { actor: string; csrf: string; zh: boolean; caseId?: string }

export function ReadingIndexes({ actor, csrf, zh, caseId }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [filter, setFilter] = useState('')
  const [pages, setPages] = useState<string[]>([])
  const after = pages.at(-1)
  const [invalid, setInvalid] = useState(false)
  const query = new URLSearchParams()
  if (caseId) query.set('case', caseId)
  if (filter) query.set('job', filter)
  if (after) query.set('after', after)
  const list = useQuery({
    queryKey: ['reading-indexes', actor, query.toString()],
    queryFn: () => loadIndexes(query.toString()),
    retry: false,
    gcTime: 0,
  })
  const { saved, issue, outstanding, submit, busy } = useIndexDecision(actor, csrf, () =>
    list.refetch(),
  )
  const fmt = (stamp: string) => new Date(stamp).toLocaleString(zh ? 'zh-CN' : 'en')
  const name = (key: string) =>
    labels[key]?.[zh ? 0 : 1] ?? t('请核对原记录', 'Check original record')
  const entries = list.isError ? undefined : list.data
  const groups = Map.groupBy(entries?.items ?? [], (row) => row.reading ?? row.job)
  return (
    <section
      className="min-w-0 space-y-4 text-sm wrap-anywhere"
      aria-label={t('正文索引', 'Text indexes')}
    >
      <div className="flex flex-wrap items-end gap-2">
        {!caseId && (
          <form
            className="flex min-w-0 flex-1 flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const key = String(new FormData(event.currentTarget).get('job') ?? '').trim()
              if (key && !z.uuid().safeParse(key).success) {
                setInvalid(true)
                return
              }
              setInvalid(false)
              setPages([])
              setFilter(key)
            }}
          >
            <label className="grid min-w-0 flex-1 gap-1">
              {t('索引任务号', 'Index job ID')}
              <input
                className={input}
                name="job"
                placeholder={t('留空查看全部', 'Leave blank for all jobs')}
              />
            </label>
            <button className={button}>{t('查找', 'Find')}</button>
          </form>
        )}
        <button
          type="button"
          className={button}
          disabled={list.isFetching || busy}
          onClick={() => void list.refetch()}
        >
          {t('刷新进展', 'Refresh progress')}
        </button>
      </div>
      {invalid && <p role="alert">{t('请输入完整的索引任务号。', 'Enter a complete job ID.')}</p>}
      <details key={outstanding || 'lookup'} open={!!outstanding}>
        <summary className="cursor-pointer font-medium">
          {t('按操作号查回索引回执', 'Find an index receipt')}
        </summary>
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void submit(String(new FormData(event.currentTarget).get('operation') ?? ''))
          }}
        >
          <label className="grid min-w-0 flex-1 gap-1">
            {t('原操作号', 'Original operation ID')}
            <input
              required
              className={input}
              name="operation"
              defaultValue={outstanding ?? ''}
              readOnly={!!outstanding}
            />
          </label>
          <button className={button} disabled={busy}>
            {t('查回', 'Look up')}
          </button>
        </form>
      </details>
      {outstanding && (
        <p role="status">
          {t('正在核对原操作', 'Checking the original operation')} · {outstanding}
        </p>
      )}
      {saved && (
        <div role="status" className="rounded-lg border p-3">
          <strong>
            {saved.action === 'retry'
              ? t('重试已受理', 'Retry accepted')
              : t('原号核验已受理', 'Verification accepted')}
          </strong>
          <p>
            {scope(saved.purpose, zh)} · {fmt(saved.at)} · {t('第', 'Attempt ')}
            {saved.generation + 1}
            {t(' 次', '')}
          </p>
          <p>
            {t('操作号', 'Operation ID')} {saved.operation}
          </p>
          <p>
            {t('任务号', 'Job ID')} {saved.job}
          </p>
        </div>
      )}
      {issue && <p role="alert">{issues[issue][zh ? 0 : 1]}</p>}
      {list.isError ? (
        <p role="alert">
          {t(
            '无法取得最新进展，请核对权限或稍后刷新。',
            'Latest progress unavailable. Check access or refresh later.',
          )}
        </p>
      ) : list.isPending ? (
        <p role="status">{t('正在查进展…', 'Loading…')}</p>
      ) : !groups.size ? (
        <p>
          {caseId
            ? t('当前工单已结束或领办已变化。', 'This case closed or changed hands.')
            : t('没有符合条件的任务。', 'No matching jobs.')}
        </p>
      ) : null}
      {[...groups].map(([id, items]) => {
        const first = items[0]
        return (
          <article key={id} className="space-y-3 rounded-lg border p-4">
            <h2 className="font-semibold">
              {first.reading
                ? t(
                    '正文 · 资料第 ' + first.version + ' 版 · 读法第 ' + first.edition + ' 版',
                    'Text · Version ' + first.version + ' · Reading ' + first.edition,
                  )
                : t('入库异常', 'Intake exception')}
            </h2>
            {first.reading && (
              <div className="text-muted-foreground">
                <p>
                  {t('资料', 'Material')} {first.material}
                </p>
                <p>
                  {t('读法', 'Reading')} {first.reading} · {first.rule}
                </p>
              </div>
            )}
            {items.map((row) => (
              <section className="space-y-2 border-t pt-3" key={row.job}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{scope(row.purpose, zh)}</h3>
                  <span className="bg-muted rounded px-2 py-1">{name(row.status)}</span>
                  {row.progress && row.status === 'running' && <span>{name(row.progress)}</span>}
                </div>
                <p>
                  {t('任务号', 'Job ID')} {row.job}
                </p>
                <dl className="text-muted-foreground grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div>
                    <dt>{t('排队时间', 'Queued')}</dt>
                    <dd>{fmt(row.queued)}</dd>
                  </div>
                  <div>
                    <dt>{t('最近进展', 'Updated')}</dt>
                    <dd>{fmt(row.updated)}</dd>
                  </div>
                  {row.reading && (
                    <div>
                      <dt>{t('尝试次数 / 查询步骤', 'Attempts / Check step')}</dt>
                      <dd>
                        {row.status === 'paused' ? 0 : row.generation + 1} / {row.step}
                      </dd>
                    </div>
                  )}
                </dl>
                <p>
                  {row.available
                    ? t(
                        '仅限获准版本检索，访问时仍需核权。',
                        'Restricted to authorized versions. Access is checked on use.',
                      )
                    : t('当前不可检索。', 'Currently unavailable for search.')}
                </p>
                {row.failure && <p className="font-medium">{name(row.failure)}</p>}
                {row.case && !row.mine && (
                  <p>
                    {row.assigned
                      ? t('已有经办人', 'Assigned')
                      : t('到工作台领取', 'Claim from the dashboard')}{' '}
                    · {row.case}
                  </p>
                )}
                {row.action && row.mine && !outstanding && saved?.case !== row.case && (
                  <form
                    key={row.snapshot}
                    className="space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void submit(
                        String(new FormData(event.currentTarget).get('reason') ?? ''),
                        row,
                      )
                    }}
                  >
                    <p>
                      {row.action === 'verify'
                        ? t(
                            '按原操作核对，查到结果后续办本项。',
                            'Check the original operation and resume only this job.',
                          )
                        : t(
                            '只重试这个版本的此项索引。',
                            'Retry this index for this version only.',
                          )}
                    </p>
                    <label className="grid gap-1">
                      {t('处理理由', 'Reason')}
                      <textarea
                        className={input + ' py-2'}
                        name="reason"
                        maxLength={240}
                        required
                      />
                    </label>
                    <button
                      className="bg-primary text-primary-foreground min-h-10 rounded-md px-4 disabled:opacity-50"
                      disabled={busy || list.isFetching}
                    >
                      {row.action === 'verify'
                        ? t('查证并续办', 'Verify and resume')
                        : t('重试本项索引', 'Retry this index')}
                    </button>
                  </form>
                )}
              </section>
            ))}
          </article>
        )
      })}
      {(after || entries?.more) && (
        <nav className="flex flex-wrap gap-2">
          <button className={button} disabled={!after} onClick={() => setPages(pages.slice(0, -1))}>
            {t('上一页', 'Previous')}
          </button>
          <button
            className={button}
            disabled={!entries?.more}
            onClick={() => {
              const next = entries?.items.at(-1)?.job
              if (next) setPages([...pages, next])
            }}
          >
            {t('下一页', 'Next')}
          </button>
        </nav>
      )}
    </section>
  )
}
