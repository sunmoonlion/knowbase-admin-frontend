'use client'

import { ReviewResult } from './mapping-review'
import { Evidence } from './field-view'
import { choices, type Comparison } from '@/contracts/standards'
import { denied, type Session, useStandardWork, useStandard } from '../api/standards'
import { Description, MappingForm } from './mapping-form'
import { TrialResults } from './trial-form'

import { Operation, problems } from '@/components/admin/operation'
export function MappingEditor({ session, data }: { session: Session; data: Comparison }) {
  const { zh, actor } = session
  const row = data.field.raw.id
  const query = useStandard(actor, 'choices/' + row, choices)
  const work = useStandardWork(session, row, async () => (await query.refetch()).error)
  const { issue } = work
  const saved = work.saved?.kind !== 'control' ? work.saved : undefined
  const revoked = denied(query.error) || issue === 'closed'
  if (revoked) return <p role="alert">{problems.closed[zh ? 0 : 1]}</p>
  return (
    <>
      <Evidence data={data} zh={zh} maintainer />
      <section className="reference-card" aria-label={zh ? '映射办理' : 'Mapping actions'}>
        <Operation work={work} zh={zh} />
        {saved && (
          <section className="reference-notice space-y-2">
            <p role="status">
              {saved.kind === 'draft'
                ? zh
                  ? '草稿已保存'
                  : 'Draft saved'
                : saved.kind === 'release'
                  ? zh
                    ? '规则已发布，重算已登记'
                    : 'Rule published and recalculations registered'
                  : saved.kind === 'review'
                    ? saved.accept
                      ? zh
                        ? '复核已同意'
                        : 'Review accepted'
                      : zh
                        ? '已退回修订'
                        : 'Returned for changes'
                    : zh
                      ? '试算已记录'
                      : 'Trial recorded'}{' '}
              · {zh ? '修订' : 'Revision'} {saved.version}
            </p>
            <code>{saved.operation}</code>
            <details open={!!query.error || saved.kind === 'review' || saved.kind === 'release'}>
              <summary>{zh ? '本次回执' : 'Operation receipt'}</summary>
              {saved.kind === 'draft' ? (
                <Description rule={saved.rule} meaning={saved.meaning} zh={zh} />
              ) : saved.kind === 'release' ? (
                <div className="space-y-2 wrap-anywhere">
                  <p>
                    {zh ? '生效规则版' : 'Published revision'} · <code>{saved.revision}</code>
                  </p>
                  <p>
                    {zh ? '复核号' : 'Review ID'} · <code>{saved.review}</code>
                  </p>
                  <ReviewResult value={saved} zh={zh} />
                  <a
                    className="primary-button"
                    href={'?tab=releases&publication=' + saved.operation}
                  >
                    {zh ? '跟踪本次重算' : 'Track recalculations'}
                  </a>
                </div>
              ) : saved.kind === 'review' ? (
                <ReviewResult value={saved} zh={zh} />
              ) : (
                <TrialResults trial={saved} zh={zh} />
              )}
            </details>
          </section>
        )}
        {query.error ? (
          <p role="alert">
            {zh ? '最新草稿暂不可用。' : 'Latest draft unavailable.'}
            <button type="button" onClick={() => void query.refetch()} className="secondary-button">
              {zh ? '重查当前修订' : 'Reload current revision'}
            </button>
          </p>
        ) : query.data ? (
          <MappingForm key={work.loaded} options={query.data} data={data} work={work} zh={zh} />
        ) : (
          <p role="status">{zh ? '正在核对科目和修订…' : 'Checking accounts and revisions…'}</p>
        )}
      </section>
    </>
  )
}
