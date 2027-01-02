import { publications, progress, type Summary, type Calculation } from '@/contracts/standards'
import { denied, useStandard, useStandardWork, type Session } from '../api/standards'
import { BatchControl, ControlResult } from './batch-control'
import { Description } from './mapping-form'
import { Operation, problems } from '@/components/admin/operation'

const states = {
  pending: ['未派', 'Unsent'],
  sent: ['在途，待查证', 'In progress'],
  failed: ['失败', 'Failed'],
  applied: ['已切换', 'Applied'],
  superseded: ['已被取代', 'Superseded'],
}
const reasons: Record<string, string[]> = {
  balance: ['勾稽未通过', 'Balance checks failed'],
  mapping: ['映射不完整', 'Incomplete mapping'],
  original_rows: ['原行已变化', 'Source rows changed'],
  source_changed: ['来源或依据变化', 'Source changed'],
  source_quality: ['原件待核', 'Check original'],
  unavailable: ['来源不可用', 'Source unavailable'],
  edition_changed: ['表格版已变化', 'Table revision changed'],
  rule_changed: ['规则已变化', 'Rule changed'],
}
type Page = { session: Session; offset: number; id?: string }

function Numbers({ data, zh }: { data: Summary; zh: boolean }) {
  return (
    <div className="space-y-2">
      <p>
        {zh ? '发布号' : 'Publication'} · <code>{data.publication}</code>
      </p>
      <p>
        {zh ? '规则版' : 'Rule revision'} · {data.revision}
      </p>
      <p>
        {(Object.keys(states) as Calculation['state'][])
          .map((k) => states[k][zh ? 0 : 1] + ' ' + data[k])
          .join(' · ')}
      </p>
      {data.reversed_by ? (
        <p>
          {zh ? '已回退' : 'Withdrawn'} · <code>{data.reversed_by}</code>
        </p>
      ) : (
        data.paused && <p role="status">{zh ? '已暂停未派项' : 'Unsent work paused'}</p>
      )}
    </div>
  )
}

function Pages({ session: { zh }, offset, id, more }: Page & { more: boolean }) {
  const link = (n: number) => '?tab=releases' + (id ? '&publication=' + id : '') + '&offset=' + n
  return (
    <nav className="reference-actions">
      {offset > 0 && (
        <a className="secondary-button" href={link(Math.max(0, offset - 20))}>
          {zh ? '上一页' : 'Previous'}
        </a>
      )}
      {more && (
        <a className="secondary-button" href={link(offset + 20)}>
          {zh ? '下一页' : 'Next'}
        </a>
      )}
    </nav>
  )
}

function Batch({ session, offset, id }: Page & { id: string }) {
  const { zh, actor } = session
  const query = useStandard(actor, 'releases/' + id + '?offset=' + offset, progress)
  const work = useStandardWork(
    session,
    'publication.' + id,
    async () => (await query.refetch()).error,
  )
  const { data, error, refetch } = query
  if (denied(error) || work.issue === 'closed')
    return <p role="alert">{problems.closed[zh ? 0 : 1]}</p>
  const saved = work.saved
  const refresh = (
    <button className="secondary-button" disabled={work.busy} onClick={() => void refetch()}>
      {zh ? '重查进度' : 'Reload progress'}
    </button>
  )
  return (
    <section className="reference-card space-y-4">
      <div className="reference-actions">
        <a href="?tab=releases" className="secondary-button">
          {zh ? '返回重算记录' : 'All recalculations'}
        </a>
        {refresh}
      </div>
      <Operation work={work} zh={zh} />
      {saved?.kind === 'control' && <ControlResult saved={saved} zh={zh} />}
      {error || (data && data.publication !== id) ? (
        <p role="alert">{zh ? '暂时无法取得最新进度。' : 'Progress unavailable.'}</p>
      ) : !data || query.isFetching ? (
        <p role="status">{zh ? '正在核对各项…' : 'Checking each item…'}</p>
      ) : (
        <>
          <Numbers data={data} zh={zh} />
          {!data.available && !data.reversed_by && (
            <p role="status">
              {zh
                ? '业务含义待核，暂不派发或重试。'
                : 'Definition needs review. Dispatch and retry are suspended.'}
            </p>
          )}
          {data.rule && data.row && (
            <details>
              <summary>{zh ? '查看已发布的映射' : 'View published mapping'}</summary>
              <Description rule={data.rule} meaning={data.meaning} zh={zh} />
              <a href={'?tab=rules&row=' + data.row} className="secondary-button">
                {zh ? '核对当时原行' : 'Check source row'}
              </a>
            </details>
          )}
          <BatchControl key={data.last + work.checkNumber} data={data} zh={zh} work={work} />
          <ol className="grid min-w-0 gap-3 lg:grid-cols-2">
            {data.items.map((t) => (
              <li key={t.id} className="min-w-0 space-y-2 rounded-lg border p-3">
                <h3 className="font-semibold">
                  {t.name
                    ? t.name + ' · ' + (t.subject ?? '') + ' · v' + t.version
                    : zh
                      ? '来源不可查'
                      : 'Source unavailable'}
                </h3>
                <p>
                  {zh ? '表格' : 'Table'} {t.edition} {t.result ? '→ ' + t.result : ''} ·{' '}
                  {states[t.state][zh ? 0 : 1]}
                </p>
                <p>
                  {zh ? '重算项' : 'Recalculation'} · <code>{t.id}</code>
                </p>
                {t.attempt && (
                  <p>
                    {zh ? '尝试号' : 'Attempt'} · <code>{t.attempt}</code>
                  </p>
                )}
                {t.reason && (
                  <p>
                    {reasons[t.reason]?.[zh ? 0 : 1] ??
                      (zh ? '核对原件和本项处理依据' : 'Check the source and evidence')}
                  </p>
                )}
                {t.material && t.version && (
                  <a
                    className="secondary-button"
                    href={
                      '?status=all&material=' +
                      t.material +
                      '&version=' +
                      t.version +
                      '&edition=' +
                      (t.result ?? t.edition)
                    }
                  >
                    {zh ? '核对本版字段' : 'Inspect fields'}
                  </a>
                )}
                {t.state === 'failed' && t.can_retry && t.attempt && !data.paused && (
                  <BatchControl
                    key={data.last + work.checkNumber}
                    failure={t.attempt}
                    data={data}
                    zh={zh}
                    work={work}
                  />
                )}
              </li>
            ))}
          </ol>
          <Pages session={session} id={id} offset={offset} more={data.more} />
        </>
      )}
    </section>
  )
}

function History({ session, offset }: Page) {
  const { zh, actor } = session
  const { data, error, refetch } = useStandard(actor, 'releases?offset=' + offset, publications)
  if (denied(error)) return <p role="alert">{problems.closed[zh ? 0 : 1]}</p>
  if (error)
    return (
      <button className="secondary-button" onClick={() => void refetch()}>
        {zh ? '重查进度' : 'Reload progress'}
      </button>
    )
  if (!data) return <p role="status">{zh ? '正在查找发布记录…' : 'Looking up publications…'}</p>
  return (
    <section className="space-y-3">
      {!data.items.length && <p>{zh ? '尚无重算记录。' : 'No recalculations yet.'}</p>}
      {data.items.map((d) => (
        <article key={d.publication} className="reference-card space-y-3">
          <Numbers data={d} zh={zh} />
          <a className="secondary-button" href={'?tab=releases&publication=' + d.publication}>
            {zh ? '查看重算明细' : 'View recalculations'}
          </a>
        </article>
      ))}
      <Pages session={session} offset={offset} more={data.more} />
    </section>
  )
}

export function Batches({ session, query }: { session: Session; query: string }) {
  const params = new URLSearchParams(query)
  const id = params.get('publication')
  const offset = Number(params.get('offset') ?? 0)
  return id ? (
    <Batch session={session} offset={offset} id={id} key={id} />
  ) : (
    <History session={session} offset={offset} />
  )
}
