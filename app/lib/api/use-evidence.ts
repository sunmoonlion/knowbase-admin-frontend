'use client'

import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import type { Case, Actor } from '@/contracts/access-review'
import {
  receipt,
  part,
  record,
  ticket,
  workspace,
  verifyProof,
  type Action,
  type Inspection,
  type Proof,
  type Ticket,
  type Workspace,
} from '@/contracts/private-evidence'
import { ApiClientError, requestJson } from '@/lib/api/client'
import { AdminReadError, readJson } from '@/lib/api/read-json'
import { randomUUID } from '@/lib/browser/random-uuid'
import { downloadBlob } from '@/lib/download'

export type Target =
  | (Case & { mode: 'apply' | 'review' })
  | (Actor & { mode: 'lookup'; op: string })
type Input = { action: Action; body: Record<string, unknown> }
type History = { proof?: Proof; workspace?: Workspace; record?: Inspection; offline?: boolean }
type Preview = {
  text: string
  id: string
  field: string
  more: boolean
  part: number
  expires: number
}
const root = '/api/admin/v1/user-data/'
const url = (id: string) => root + 'evidence/' + z.uuid().parse(id)
const denied = (e: unknown) =>
  e instanceof AdminReadError && [401, 403, 404, 409].includes(e.status ?? 0)

function recover(key: string): Ticket | 'storage' | undefined {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw) return ticket.parse(JSON.parse(raw))
  } catch {
    return 'storage'
  }
  return undefined
}
async function proofById(op: string, action?: Action) {
  const result = await readJson(receipt, root + 'evidence/receipts/' + z.uuid().parse(op))
  return verifyProof(result, op, action)
}
function validate(target: Target, r: Inspection) {
  if (
    (target.mode === 'apply' &&
      (r.origin !== target.id || r.application.revision !== target.revision)) ||
    (target.mode === 'review' &&
      (r.case !== target.id || (r.decision && r.decision.revision !== target.revision)))
  )
    throw new Error('Different evidence case or revision')
  return r
}

async function refresh(target: Target, last: Ticket | undefined): Promise<History> {
  const prior = last ? await proofById(last.operation, last.action) : undefined
  if (prior) validate(target, prior.request)
  if (target.mode === 'lookup') {
    const original = await proofById(target.op)
    if (prior && prior.request.case !== original.request.case) throw new Error('Unrelated case')
    return { record: original.request, proof: prior ?? original }
  }
  if (target.mode === 'review') {
    if (prior) return { proof: prior, record: prior.request }
    return {
      record: validate(
        target,
        await readJson(record, url(target.id) + '/review?revision=' + target.revision),
      ),
    }
  }
  try {
    const w = await readJson(
      workspace,
      root + 'cases/' + target.id + '/evidence?revision=' + target.revision,
    )
    if (!w.eligible) return { workspace: w }
    if (
      w.request &&
      (w.request.material !== w.material || w.request.application.version !== w.version)
    )
      throw new Error('Wrong private version')
    return {
      proof: prior,
      workspace: w,
      record: w.request ? validate(target, w.request) : undefined,
    }
  } catch (e) {
    if (!prior || denied(e)) throw e
    return { proof: prior, offline: true }
  }
}

export function useEvidence(target: Target) {
  const key = [
    'evidence',
    target.actor,
    target.mode,
    target.mode === 'lookup' ? target.op : target.id + '/' + target.revision,
  ].join('/')
  const [saved, setSaved] = useState(() => recover(key))
  const last = saved === 'storage' ? undefined : saved
  const [proof, setProof] = useState<Proof>()
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<'storage' | 'denied' | 'rejected' | 'unknown'>()
  const [preview, show] = useState<Preview>()
  const locked = useRef(false)
  const epoch = useRef(0)
  const query = useQuery({
    queryKey: [key, last?.operation],
    gcTime: 0,
    retry: false,
    queryFn: () => refresh(target, last),
    enabled: !busy && saved !== 'storage',
    refetchInterval: (q) => (q.state.data?.record?.state === 'approved' ? 3500 : false),
  })
  const blocked = denied(query.error) || fault === 'denied'
  const hidden = blocked || query.data?.workspace?.eligible === false
  const confirmed = hidden ? undefined : (query.data?.proof ?? proof)
  const current = hidden ? undefined : (query.data?.record ?? proof?.request)
  const offline = query.isError || query.data?.offline
  const allowed = !hidden && !offline && !busy && current?.state === 'approved'
  const visible = allowed && current?.case === preview?.id ? preview : undefined
  useEffect(() => {
    const invalidate = () => {
      epoch.current++
    }
    const close = () => {
      invalidate()
      show(undefined)
    }
    window.addEventListener('pagehide', close)
    document.addEventListener('visibilitychange', close)
    return () => {
      invalidate()
      window.removeEventListener('pagehide', close)
      document.removeEventListener('visibilitychange', close)
    }
  }, [])
  useEffect(() => {
    if (!preview) return
    const timer = setTimeout(
      () => show(undefined),
      allowed ? Math.max(0, preview.expires - Date.now()) : 0,
    )
    return () => clearTimeout(timer)
  }, [preview, allowed])

  async function perform({ action, body }: Input) {
    if (
      locked.current ||
      hidden ||
      offline ||
      !query.data ||
      saved === 'storage' ||
      (last && !confirmed)
    )
      return
    const viewing = action === 'view' || action === 'export'
    const path =
      action === 'apply' && target.mode === 'apply'
        ? root + 'cases/' + target.id + '/evidence'
        : current
          ? url(current.case) + '/' + (viewing ? 'access' : action)
          : null
    if (!path) return
    const operation = randomUUID(),
      job = { operation, action }
    const generation = epoch.current
    locked.current = true
    setBusy(true)
    setFault(undefined)
    show(undefined)
    try {
      try {
        sessionStorage.setItem(key, JSON.stringify(job))
      } catch {
        setFault('storage')
        return
      }
      setSaved(job)
      setProof(undefined)
      const started = Date.now()
      const raw = await requestJson<unknown>(path, {
        method: 'POST',
        csrfToken: target.csrf,
        body: { ...body, operation },
      })
      if (!viewing) {
        const r = validate(target, record.parse(raw))
        if (action !== 'apply' && r.case !== current?.case) throw new Error('Wrong case')
        setProof(verifyProof({ request: r, access: null }, operation, action))
        return
      }
      const data = part.parse(raw)
      const a = data.receipt
      const ttl = Date.parse(data.expires) - Date.parse(data.checked)
      if (
        !current ||
        current.decision?.operation !== body.approval ||
        current.decision?.expires !== data.expires ||
        a.operation !== operation ||
        a.action !== action ||
        a.field !== body.field ||
        a.part !== body.part ||
        (action === 'export') !== !!data.filename
      )
        throw new Error('Wrong access result')
      const checked = await proofById(operation, action)
      if (
        checked.request.case !== current.case ||
        checked.request.decision?.operation !== body.approval
      )
        throw new Error('Wrong grant')
      setProof(checked)
      if (
        checked.request.state !== 'approved' ||
        generation !== epoch.current ||
        document.hidden ||
        started + ttl <= Date.now()
      )
        return
      if (action === 'view')
        show({
          text: data.content,
          id: current.case,
          field: a.field,
          part: a.part,
          more: a.more,
          expires: started + ttl,
        })
      else if (data.filename) {
        if (!new RegExp('^evidence-' + operation + '\\.(json|txt|bin)$').test(data.filename))
          throw new Error()
        const bytes = Uint8Array.from(atob(data.content), (s) => s.charCodeAt(0))
        if (a.size !== bytes.length) throw new Error()
        downloadBlob(new Blob([bytes]), data.filename)
      }
    } catch (e) {
      if (
        e instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(e.status) &&
        e.problem.code !== 'lookup_original'
      ) {
        try {
          if (last) sessionStorage.setItem(key, JSON.stringify(last))
          else sessionStorage.removeItem(key)
          setSaved(last)
        } catch {
          setFault('storage')
          return
        }
        setFault([401, 403, 404].includes(e.status) ? 'denied' : 'rejected')
      } else setFault('unknown')
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  return {
    perform,
    current,
    proof: confirmed,
    workspace: blocked ? undefined : query.data?.workspace,
    busy,
    preview: visible,
    clear: () => show(undefined),
    refresh: () => void query.refetch(),
    loading: query.isLoading,
    pending: last && !confirmed ? last.operation : undefined,
    error:
      saved === 'storage' || fault === 'storage'
        ? 'storage'
        : blocked
          ? 'denied'
          : fault === 'rejected'
            ? 'rejected'
            : offline
              ? 'offline'
              : !confirmed && fault === 'unknown'
                ? 'unknown'
                : undefined,
  } as const
}
