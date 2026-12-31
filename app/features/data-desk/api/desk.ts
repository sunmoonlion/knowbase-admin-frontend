import { type Area, type Result, parseDesk, parseIdentity } from '../model/desk'

const root = '/api/auth/admin/data-desk/'
const options = { cache: 'no-store', redirect: 'error', credentials: 'same-origin' } as const
export class Denied extends Error {
  constructor(readonly status: number) {
    super('Desk request denied')
  }
}

export async function identity() {
  const response = await fetch(root + 'entry', { ...options, signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Denied(response.status)
  return parseIdentity(await response.json())
}

export async function send(
  area: Area,
  csrf: string,
  session: Result | undefined,
  action: string,
  params: Record<string, unknown> = {},
) {
  const response = await fetch(root + area, {
    ...options,
    method: 'POST',
    signal: AbortSignal.timeout(16000),
    headers: { 'content-type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ ...params, action, policy: session?.policy, nonce: session?.nonce }),
  })
  if (!response.ok) throw new Denied(response.status)
  const reply = parseDesk(area, await response.json())
  if (action === 'detail') {
    const [row] = reply.items
    if (
      reply.items.length !== 1 ||
      row.id !== params.case_id ||
      row.revision !== params.revision ||
      reply.operator !== session?.operator ||
      reply.current !== session?.current
    )
      throw new Error('Case changed')
  } else if (reply.source_review) throw new Error('Unexpected source detail')
  return reply
}
