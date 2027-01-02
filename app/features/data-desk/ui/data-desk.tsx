'use client'

import { Fragment, useState } from 'react'
import { ChevronLeft, ChevronRight, Menu, Search, X } from 'lucide-react'
import { LogoutButton } from '@/components/auth/logout-button'
import { filterNavigationByRoles } from '@/lib/navigation'
import { ReadingIndexes } from './reading-indexes'
import { ReadingDecision } from './reading-decision'
import { ContributionPanel } from './contribution-review'
import { FilingCard } from './contribution-history'
import { DisposalPanel } from './disposal'
import { AccessDecision, InterventionEntry } from '@/components/admin/access-decision'
import { Evidence, EvidenceEntry, EvidenceLookup } from '@/components/admin/private-evidence'
import { QualityPanel } from './quality-panel'
import { MemberPanel } from './member-panel'
import { OriginPanel } from './origin-panel'
import { useDesk } from '../api/use-desk'
import {
  areas,
  policy,
  problemLabel,
  type SourceReview,
  type Identity,
  type View,
  type Row,
  type Area,
} from '../model/desk'

const navTitles: Record<string, string[]> = {
  'knowledge-diagnostics': ['取证服务检查', 'Evidence service'],
  'reading-indexes': ['正文索引', 'Text indexes'],
  'user-data-access-reviews': ['授权与使用', 'Permissions and access'],
  'user-data-standards': ['标准化管理', 'Standardization'],
  'user-data-vocabulary': ['词表与分类', 'Vocabulary'],
  'user-data-objects': ['对象管理', 'Objects'],
  'user-data-records': ['资料管理', 'Materials'],
  settings: ['界面设置', 'Settings'],
}
const events: Record<string, string[]> = {
  received: ['受理', 'Received'],
  claim: ['领取', 'Claimed'],
  assign: ['分派', 'Assigned'],
  revoked: ['退回待领', 'Returned'],
  resolved: ['已办结', 'Resolved'],
  deferred: ['保留待核', 'Pending review'],
  returned: ['退回来源', 'Returned to source'],
  supplemented: ['收到补件', 'Supplement received'],
}
const btn =
  'inline-flex min-h-9 items-center justify-center rounded-md border bg-background px-3 text-sm hover:bg-muted disabled:opacity-50'
const primary =
  'inline-flex min-h-9 items-center justify-center rounded-md bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50'

export function DataDesk({
  locale,
  initial,
}: {
  locale: string
  initial: Identity
}): React.JSX.Element {
  const desk = useDesk(initial)
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [term, setTerm] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const zh = locale === 'zh-CN'
  const t = (chinese: string, english: string) => (zh ? chinese : english)
  const label = (a: Area) =>
    a === 'governance' ? t('数据治理', 'Governance') : t('数据供给', 'Supply')
  const time = (value: string | null) =>
    value
      ? new Date(value).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
      : t('未设期限', 'No deadline')
  const title = (row: Row): string =>
    zh
      ? row.label
      : {
          contribution: 'Review a public contribution',
          disposal: 'Review a material decision',
          evidence: 'Review private evidence',
          access: 'Review permissions and access',
          origin: 'Check source evidence',
          members: 'Review records in a table',
          quality: 'Reading quality review',
          return: 'Source returned for review',
          job: row.area === 'supply' ? 'Collection failure' : 'Text index failure',
        }[row.kind]
  const link = filterNavigationByRoles(
    desk.session.governance?.current ? [desk.session.governance.current] : [],
  )
  const domain = (area: Area) => {
    const state = desk.session[area]
    const names: Record<string, string> = policy[area].roles
    if (state === undefined) return null
    if (!state)
      return (
        <div className="flex flex-wrap items-center gap-2" key={area} role="status">
          {label(area)} · {t('暂时无法核验', 'Unavailable')}
          <button className={btn} onClick={desk.refresh}>
            {t('重查', 'Retry')}
          </button>
        </div>
      )
    if (!state.assigned.length) return null
    return (
      <label key={area} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        {label(area)}
        <select
          aria-label={label(area) + t('岗位', ' role')}
          className="bg-background h-9 max-w-full rounded-md border px-2"
          disabled={desk.busy}
          value={state.current ?? ''}
          onChange={(e) => void desk.execute(area, 'select', { role: e.currentTarget.value })}
        >
          {!state.current && (
            <option value="" disabled>
              {t('选择岗位', 'Select role')}
            </option>
          )}
          {state.assigned.map((role) => (
            <option key={role} value={role}>
              {zh ? names[role] : role.split('.')[1]?.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const selected = areas.some((a) => desk.session[a]?.current)
  const missing = areas.some(
    (a) => (desk.filter.area === 'all' || desk.filter.area === a) && desk.session[a] === null,
  )
  const none = desk.user?.areas.length === 0
  const showManagement = areas.some((a) => desk.session[a]?.current?.endsWith('.supervisor'))
  const views: View[] = showManagement ? ['mine', 'available', 'supervise'] : ['mine', 'available']
  const alert = {
    changed: t('事项或岗位已变更，请重新核对。', 'Check the current item and role.'),
    saved: t('经办记录已保存。', 'Assignment recorded.'),
    unknown: t(
      '未收到确认，可按原操作号查回。',
      'No confirmation. Look up the original operation.',
    ),
    expired: t('登录已失效。', 'Your session has expired.'),
  }
  const detail = desk.focus
  const duty = desk.session.governance?.current
  const disposal = duty && policy.governance.actions.disposal_workspace.includes(duty)
  const intake = duty === 'knowbase.intake'
  const contributions = duty === 'knowbase.contribution'
  const review =
    intake && desk.user && detail?.row.area === 'governance' && detail.row.action === 'detail'
      ? {
          actor: desk.user.actor,
          csrf: desk.user.csrf,
          zh,
          id: detail.row.id,
          revision: detail.row.revision,
        }
      : null
  const ReviewPanel =
    detail &&
    {
      origin: OriginPanel,
      members: MemberPanel,
      quality: QualityPanel,
      evidence: null,
      disposal: null,
      contribution: null,
      access: null,
      job: null,
      return: null,
    }[detail.row.kind]
  const navigation = (
    <nav aria-label={t('管理导航', 'Administration navigation')} className="space-y-4 p-4 text-sm">
      <div className="text-muted-foreground">{t('工作台', 'Workspace')}</div>
      <button
        className="bg-muted w-full rounded-md px-3 py-2 text-left font-semibold"
        onClick={() => {
          desk.search({ view: 'mine' })
          setOpen(false)
        }}
      >
        {t('待我处理', 'My queue')}
      </button>
      {desk.session.supply?.current && (
        <button
          className="block"
          onClick={() => {
            desk.search({ area: 'supply' })
            setOpen(false)
          }}
        >
          {label('supply')}
        </button>
      )}
      {desk.session.governance?.current && (
        <>
          <button
            className="block"
            onClick={() => {
              desk.search({ area: 'governance' })
              setOpen(false)
            }}
          >
            {label('governance')}
          </button>
          {link
            .filter((item) => item.key !== 'dashboard')
            .map((item) => (
              <a className="block hover:underline" key={item.key} href={'/' + locale + item.path}>
                {navTitles[item.key]?.[zh ? 0 : 1]}
              </a>
            ))}
        </>
      )}
    </nav>
  )
  if (!desk.user)
    return (
      <main className="mx-auto mt-16 max-w-lg space-y-4 p-6" role="alert">
        <p>
          {desk.feedback === 'expired'
            ? alert.expired
            : t('暂时无法核对登录。', 'Login unavailable.')}
        </p>
        <a className={btn} href={'/' + locale + '/login'}>
          {t('重新登录', 'Sign in')}
        </a>
        <button className={btn} onClick={desk.refresh}>
          {t('重查', 'Retry')}
        </button>
      </main>
    )
  return (
    <div className="bg-background min-h-screen" data-route-class="authenticated-workspace">
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        {selected && (
          <>
            <button
              aria-label={t('打开导航', 'Open navigation')}
              onClick={() => setOpen(true)}
              className="p-1 lg:hidden"
            >
              <Menu size={18} />
            </button>
            <button
              className="hidden p-1 lg:block"
              aria-label={t('切换导航', 'Toggle navigation')}
              onClick={() => setCollapsed((v) => !v)}
            >
              <Menu size={18} />
            </button>
          </>
        )}
        <h1 className="text-lg font-semibold">{t('统一数据管理中心', 'Data administration')}</h1>
        <span className="ml-auto max-w-full truncate text-sm">
          {t('当前账号 ', 'Signed in as ') + desk.user.name}
        </span>
        <LogoutButton
          locale={locale}
          csrfToken={desk.user.csrf}
          label={t('退出', 'Sign out')}
          errorLabel={t('退出失败', 'Sign out failed')}
        />
      </header>
      {open && selected && (
        <aside className="bg-background fixed inset-0 z-40 lg:hidden">
          <button
            className="m-3 p-2"
            onClick={() => setOpen(false)}
            aria-label={t('关闭导航', 'Close navigation')}
          >
            <X />
          </button>
          {navigation}
        </aside>
      )}
      <div className="flex">
        {selected && !collapsed && (
          <aside className="hidden min-h-[90vh] w-56 shrink-0 border-r lg:block">
            {navigation}
          </aside>
        )}
        <main className="mx-auto max-w-6xl min-w-0 flex-1 space-y-5 p-4 sm:p-7">
          <div className="flex flex-wrap gap-4">{areas.map(domain)}</div>
          {none && (
            <p role="status">
              {t(
                '暂无可办业务。请联系管理员分配岗位。',
                'No assignments. Contact an administrator.',
              )}
            </p>
          )}
          {!none &&
            !selected &&
            (desk.waiting || areas.some((a) => desk.session[a]?.assigned.length)) && (
              <p>
                {desk.waiting
                  ? t('正在核验岗位…', 'Checking access…')
                  : t('选择岗位后查看待办。', 'Choose a role to see assigned work.')}
              </p>
            )}
          {(desk.feedback || desk.receipt || desk.pending) && (
            <p role="status" className="text-sm">
              {desk.feedback && alert[desk.feedback]}{' '}
              <span className="break-all">{desk.pending ?? desk.receipt}</span>
              {desk.retry && (
                <button className={btn} onClick={desk.retry}>
                  {t('按原号重查', 'Look up receipt')}
                </button>
              )}
            </p>
          )}
          {!detail && contributions && (
            <ContributionPanel user={desk.user} key={desk.user.actor + duty} />
          )}
          {!detail && disposal && (
            <DisposalPanel key={desk.user.actor + duty} user={desk.user} duty={duty} />
          )}
          {!detail &&
            (intake || desk.session.governance?.current === 'knowbase.evidence_review') && (
              <EvidenceLookup
                key={desk.user.actor + desk.session.governance?.current}
                user={desk.user}
              />
            )}
          {!detail && intake && (
            <Fragment key={desk.user.actor}>
              <OriginPanel actor={desk.user.actor} csrf={desk.user.csrf} zh={zh} />
              <MemberPanel actor={desk.user.actor} csrf={desk.user.csrf} zh={zh} />
              <ReadingDecision actor={desk.user.actor} zh={zh} />
            </Fragment>
          )}
          {selected && !detail && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {views.map((view) => (
                  <button
                    key={view}
                    className={desk.filter.view === view ? primary : btn}
                    onClick={() => desk.search({ view })}
                  >
                    {view === 'mine'
                      ? t('待我处理', 'My queue')
                      : view === 'available'
                        ? t('可领取', 'Available')
                        : t('主管分派', 'Assign')}
                  </button>
                ))}
                <button className={btn + ' ml-auto'} disabled={desk.busy} onClick={desk.refresh}>
                  {t('刷新', 'Refresh')}
                </button>
              </div>
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  desk.search({ term: term.trim() })
                }}
              >
                <input
                  className="h-9 w-56 min-w-0 flex-1 rounded-md border px-3 text-sm"
                  aria-label={t('搜索事项', 'Find item')}
                  placeholder={t('事项号或待办名称', 'Case ID or title')}
                  maxLength={96}
                  value={term}
                  onChange={(e) => setTerm(e.currentTarget.value)}
                />
                <button className={btn}>
                  <Search size={14} className="mr-1" />
                  {t('搜索', 'Search')}
                </button>
                <button
                  className={btn}
                  type="button"
                  aria-expanded={advanced}
                  onClick={() => setAdvanced((v) => !v)}
                >
                  {t('高级', 'Advanced')}
                  {desk.filter.due ? ' · ' + t('临期', 'Due soon') : ''}
                </button>
                {advanced && (
                  <label className="w-full text-sm">
                    <input
                      type="checkbox"
                      checked={desk.filter.due}
                      onChange={(e) => desk.search({ due: e.currentTarget.checked })}
                    />{' '}
                    {t('仅看逾期和 24 小时内到期', 'Overdue or due in 24 hours')}
                  </label>
                )}
              </form>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <button className={btn} onClick={() => desk.search({ area: 'all' })}>
                  {t('全部', 'All')}
                </button>
                {areas.map((a) =>
                  desk.session[a]?.current ? (
                    <button
                      key={a}
                      aria-pressed={desk.filter.area === a}
                      onClick={() => desk.search({ area: a })}
                      className={desk.filter.area === a ? primary : btn}
                    >
                      {label(a)} {desk.pages[a]?.count ?? ''}
                    </button>
                  ) : null,
                )}
              </div>
              {desk.waiting && <p role="status">{t('正在核对待办…', 'Checking queue…')}</p>}
              {desk.visible.length > 0 && (
                <ul className="divide-y border-y">
                  {desk.visible.map((row) => (
                    <li
                      key={row.area + row.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-4"
                    >
                      <div className="min-w-0">
                        <h2 className="font-semibold">{title(row)}</h2>
                        {row.filing && <FilingCard row={row} />}
                        <p className="text-muted-foreground mt-1 text-xs break-all">
                          {label(row.area)} · {row.id}
                        </p>
                        <p className="mt-2 text-xs">
                          {time(row.due_at)} · {t('修订', 'Revision')} {row.revision}
                          {row.action === 'assign' &&
                            (row.assigned
                              ? t(' · 已分派', ' · Assigned')
                              : t(' · 待分派', ' · Unassigned'))}
                        </p>
                      </div>
                      <button
                        className={row.action === 'claim' ? primary : btn}
                        disabled={desk.busy || !!(desk.pending && row.action === 'claim')}
                        onClick={() =>
                          void desk.execute(
                            row.area,
                            row.action === 'claim' ? 'claim' : 'detail',
                            {
                              case_id: row.id,
                              revision: row.revision,
                              ...(row.action === 'claim' ? { operation: crypto.randomUUID() } : {}),
                            },
                            row,
                          )
                        }
                      >
                        {row.action === 'claim'
                          ? t('领取', 'Claim')
                          : row.action === 'assign'
                            ? t('分派', 'Assign')
                            : t('查看', 'View')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!desk.waiting && desk.visible.length === 0 && (
                <div className="space-y-3 border-y py-8 text-sm">
                  <p>
                    {missing
                      ? t(
                          '部分待办暂时无法核验。请重查后再确认。',
                          'Some queues are unavailable. Recheck before continuing.',
                        )
                      : areas.some((a) => desk.pages[a]?.count != null)
                        ? t('当前范围没有待办。', 'No cases in this view.')
                        : t('当前岗位没有可显示的队列。', 'No queue available for this role.')}
                  </p>
                  <button
                    className={btn}
                    onClick={() => {
                      setTerm('')
                      desk.search({ area: 'all', due: false, term: '' })
                    }}
                  >
                    {t('清除筛选', 'Clear filters')}
                  </button>
                </div>
              )}
              {(desk.more || desk.trail.length > 1) && (
                <div className="flex gap-2">
                  <button className={btn} disabled={desk.trail.length < 2} onClick={desk.previous}>
                    <ChevronLeft size={14} />
                    {t('上一页', 'Previous')}
                  </button>
                  <button className={btn} disabled={!desk.more} onClick={desk.next}>
                    {t('下一页', 'Next')}
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </>
          )}
          {detail && (
            <section aria-label={t('事项详情', 'Case detail')} className="space-y-5">
              <button className={btn} onClick={desk.close}>
                {t('返回待办', 'Back to queue')}
              </button>
              <h2 className="text-lg font-semibold">{title(detail.row)}</h2>
              <p className="text-sm break-all">
                {label(detail.row.area)} · {detail.row.id} · {t('修订', 'Revision')}{' '}
                {detail.row.revision} · {time(detail.row.due_at)}
              </p>
              {contributions &&
                detail.row.area === 'governance' &&
                detail.row.kind === 'contribution' &&
                detail.row.action === 'detail' && (
                  <ContributionPanel
                    key={desk.user.actor + detail.row.id + detail.row.revision}
                    user={desk.user}
                    target={detail.row}
                  />
                )}
              {review && ReviewPanel && (
                <ReviewPanel
                  key={[review.actor, review.id, review.revision].join('/')}
                  {...review}
                />
              )}
              {review && ['job', 'quality', 'members'].includes(detail.row.kind) && (
                <AccessDecision
                  key={'audit-' + review.id + review.revision}
                  target={review}
                  mode="refer"
                />
              )}
              {review && ['job', 'quality', 'members'].includes(detail.row.kind) && (
                <EvidenceEntry key={'private-' + review.id + review.revision} target={review} />
              )}
              {review && ['job', 'quality', 'members'].includes(detail.row.kind) && (
                <InterventionEntry
                  key={'restriction-' + review.id + review.revision}
                  target={review}
                />
              )}
              {disposal &&
                detail.row.kind === 'disposal' &&
                detail.row.action === 'detail' &&
                detail.row.area === 'governance' && (
                  <DisposalPanel
                    key={desk.user.actor + duty + detail.row.id + detail.row.revision}
                    user={desk.user}
                    duty={duty}
                    target={detail.row}
                  />
                )}
              {detail.row.kind === 'evidence' &&
                detail.row.area === 'governance' &&
                desk.session.governance?.current === 'knowbase.evidence_review' &&
                detail.row.action === 'detail' && (
                  <Evidence
                    key={desk.user.actor + detail.row.id + detail.row.revision}
                    target={{
                      actor: desk.user.actor,
                      csrf: desk.user.csrf,
                      id: detail.row.id,
                      revision: detail.row.revision,
                      mode: 'review',
                    }}
                  />
                )}
              {detail.row.kind === 'access' &&
                detail.row.area === 'governance' &&
                desk.session.governance?.current === 'knowbase.audit' &&
                detail.row.action === 'detail' && (
                  <a
                    className="block py-3 underline"
                    href={
                      '/' +
                      locale +
                      '/user-data/access-reviews?case=' +
                      detail.row.id +
                      '&revision=' +
                      detail.row.revision
                    }
                  >
                    {t('核查授权与使用', 'Check permissions and access')}
                  </a>
                )}
              {detail.row.kind === 'return' &&
                detail.data.source_review &&
                desk.session.supply?.current === 'knowfeed.collect_ops' && (
                  <SourceEvidence data={detail.data.source_review} zh={zh} />
                )}
              {review && detail.row.kind === 'job' && (
                <ReadingIndexes
                  key={[review.actor, review.id, review.revision].join('/')}
                  actor={review.actor}
                  csrf={review.csrf}
                  zh={zh}
                  caseId={review.id}
                />
              )}
              {detail.row.kind === 'job' &&
                detail.row.area === 'supply' &&
                detail.data.source_id && (
                  <p className="text-sm break-all">
                    {t('原作业号', 'Source job')} {detail.data.source_id}
                  </p>
                )}
              {detail.row.action === 'assign' &&
                (detail.data.candidates.length === 0 ? (
                  <p>{t('暂无在岗且可接手的人员。', 'No eligible operators online.')}</p>
                ) : (
                  <form
                    className="flex max-w-lg flex-col gap-3"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const data = new FormData(e.currentTarget)
                      void desk.execute(detail.row.area, 'assign', {
                        case_id: detail.row.id,
                        revision: detail.row.revision,
                        recipient: data.get('recipient'),
                        reason: data.get('reason'),
                        operation: crypto.randomUUID(),
                      })
                    }}
                  >
                    <select
                      required
                      className={btn}
                      name="recipient"
                      aria-label={t('接手人', 'Recipient')}
                      defaultValue=""
                    >
                      <option value="">{t('选择接手人', 'Select recipient')}</option>
                      {detail.data.candidates.map((c) => (
                        <option value={c.actor_id} key={c.actor_id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      className={btn}
                      maxLength={240}
                      name="reason"
                      aria-label={t('分派理由', 'Reason')}
                      placeholder={t('填写分派理由', 'Reason for assignment')}
                    />
                    <button className={primary} disabled={desk.busy}>
                      {t('确认分派', 'Confirm assignment')}
                    </button>
                  </form>
                ))}
              <h3 className="font-semibold">{t('办理记录', 'History')}</h3>
              <ol className="space-y-2 text-sm">
                {detail.data.history.map((h) => (
                  <li key={h.revision}>
                    {events[h.kind]?.[zh ? 0 : 1]} · {time(h.at)}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </main>
      </div>
    </div>
  )
}

function SourceEvidence({ data, zh }: { data: SourceReview; zh: boolean }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { request: r } = data
  const name = { pages: t('按页文字', 'Pages'), text: t('正文', 'Text'), table: t('表格', 'Table') }
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm wrap-anywhere">
      <h3 className="font-semibold">
        {problemLabel(r.problem, zh)} · {r.field}
      </h3>
      <p>
        {t('证据位置', 'Evidence location')} {r.location}
      </p>
      <p>{r.reason}</p>
      <p>
        {t('渠道原件', 'Channel document')} {data.channel} · {data.document}
      </p>
      <p>
        {t('原作业号', 'Source job')} {data.job}
      </p>
      <p>
        {t('采集尝试', 'Fetch attempt')} {data.attempt}
      </p>
      <p>
        {data.started} – {data.finished}
      </p>
      <p>
        {t('交接号', 'Handoff')} {r.handoff}
      </p>
      <p>
        {t('交付项', 'Delivery')} {data.delivery}
      </p>
      <p>
        {t('资料', 'Material')} {r.material_id} · v{r.version_no}
      </p>
      <p>SHA-256 {r.sha256}</p>
      <p>
        {name[r.kind]} · {r.rule} · {r.source}
      </p>
      <p>
        {t('退回决定号', 'Return ID')} {r.operation}
      </p>
      <p>
        {t(
          '先查原尝试。更正须另记版本和交接，未重新采集或扣费。',
          'Check this attempt first. Corrections need a separate version and handoff. No new collection or charge.',
        )}
      </p>
    </section>
  )
}
