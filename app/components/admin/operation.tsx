import type { useDecision } from '@/lib/api/use-decision'

type Work = Pick<ReturnType<typeof useDecision>, 'issue' | 'busy' | 'outstanding' | 'lookup'>
export const problems = {
  unknown: [
    '未能确定是否已保存，只能按原号查回。',
    'No confirmed response. Look up the original operation.',
  ],
  closed: [
    '当前岗位、权限或原行已不可用，请返回工作台。',
    'This role or source is unavailable. Return to the dashboard.',
  ],
  invalid: [
    '核对适用日期、输入行、单位、公式及试算样例。未保存本次改动。',
    'Check dates, inputs, units, calculation and examples. Nothing was saved.',
  ],
  conflict: [
    '原行、规则、草稿、试算或影响范围已经变化。请核对当前修订。',
    'The source, revision, trial or affected scope changed. Check the latest version.',
  ],
  storage: [
    '无法在本机保留操作号，未发起新操作。',
    'Unable to store an operation ID. No new request was sent.',
  ],
  missing: [
    '尚未查到本人可见的回执。保留原号，稍后再查。',
    'No accessible receipt yet. Keep the original ID and check again.',
  ],
  latest: ['已查到回执，暂时无法取得最新修订。', 'Receipt confirmed. Latest revision unavailable.'],
}
export function Operation({
  work,
  zh,
  revision = false,
  messages = problems,
}: {
  work: Work
  zh: boolean
  revision?: boolean
  messages?: typeof problems
}): React.JSX.Element {
  const { issue, outstanding, busy } = work
  return (
    <>
      {issue && <p role="alert">{messages[issue][zh ? 0 : 1]}</p>}
      {!outstanding && (
        <details>
          <summary>{zh ? '查本人历史回执' : 'Find my earlier receipt'}</summary>
          <form
            className="reference-actions mt-3"
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              const id = String(data.get('operation') ?? '').trim()
              void work.lookup(revision ? id + '@' + data.get('expected') : id)
            }}
          >
            <label className="schema-field min-w-0">
              {zh ? '原操作号' : 'Original operation ID'}
              <input name="operation" required maxLength={36} autoComplete="off" />
            </label>
            {revision && (
              <label className="schema-field min-w-0">
                {zh ? '提交时的修订' : 'Revision at submission'}
                <input name="expected" type="number" required min="0" step="1" />
              </label>
            )}
            <button className="secondary-button" disabled={busy}>
              {zh ? '查本人回执' : 'View receipt'}
            </button>
          </form>
        </details>
      )}
      {outstanding && (
        <section className="space-y-2">
          <p>
            {zh ? '待核操作号' : 'Pending operation'} · <code>{outstanding.split('@')[0]}</code>
            {revision && (
              <span>
                {' '}
                · {zh ? '提交时的修订' : 'Revision at submission'} {outstanding.split('@')[1]}
              </span>
            )}
          </p>
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => void work.lookup(outstanding)}
          >
            {zh ? '按原号查回' : 'Check original operation'}
          </button>
        </section>
      )}
      {busy && <p role="status">{zh ? '正在核对回执…' : 'Checking receipt…'}</p>}
    </>
  )
}
