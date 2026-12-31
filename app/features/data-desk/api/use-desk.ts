'use client'

import { z } from 'zod'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  areas,
  isAllowed,
  merge,
  type Identity,
  type Area,
  type View,
  type Row,
  type Status,
  type Result,
  type Positions,
} from '../model/desk'
import { identity, send, Denied } from './desk'

type Filter = { view: View; term: string; due: boolean; area: 'all' | Area }
type Focus = { row: Row; data: Result }
const size = 10
const check = z.object({
  area: z.enum(areas),
  action: z.enum(['claim', 'assign']),
  operation: z.uuid(),
  case_id: z.uuid(),
  revision: z.number().int().positive(),
})
type Pending = z.infer<typeof check>
function saved(key: string) {
  try {
    const parsed = check.safeParse(JSON.parse(sessionStorage.getItem(key) ?? 'null'))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export function useDesk(initial: Identity) {
  const [user, setUser] = useState<Identity | null>(initial)
  const [session, setSession] = useState<Status>({})
  const [pages, setPages] = useState<Status>({})
  const [focus, setFocus] = useState<Focus>()
  const [filter, setFilter] = useState<Filter>({ view: 'mine', term: '', due: false, area: 'all' })
  const [trail, setTrail] = useState<Positions[]>([{}])
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(true)
  const [feedback, setFeedback] = useState<'saved' | 'changed' | 'unknown' | 'expired' | null>(null)
  const key = 'data-case/' + initial.actor
  const [retry, setRetry] = useState<Pending>()
  const [receipt, setReceipt] = useState<string>()
  const serial = useRef(0)
  const invalidate = useCallback(() => {
    serial.current++
  }, [])
  const locked = useRef(false)
  const { visible, after, more } = merge(pages, trail.at(-1)!, size)

  function wipe() {
    serial.current++
    setPages({})
    setFocus(undefined)
    setSession({})
    setWaiting(true)
  }

  async function refresh(allowRecheck = true): Promise<void> {
    if (locked.current) return
    const id = ++serial.current
    let person: Identity
    try {
      person = await identity()
    } catch (error) {
      if (serial.current === id) {
        wipe()
        setUser(null)
        setRetry(undefined)
        setWaiting(false)
        if (error instanceof Denied && error.status === 401) setFeedback('expired')
      }
      return
    }
    if (serial.current !== id) return
    if (person.actor !== initial.actor) {
      wipe()
      setUser(null)
      setRetry(undefined)
      window.location.reload()
      return
    }
    const waitingFor = saved(key)
    if (waitingFor && person.areas.includes(waitingFor.area)) {
      setRetry(waitingFor)
      setFeedback('unknown')
    }
    setUser(person)
    let stale = false
    await Promise.all(
      areas.map(async (area) => {
        if (!person.areas.includes(area)) {
          setSession((old) => ({ ...old, [area]: undefined }))
          setPages((old) => ({ ...old, [area]: undefined }))
          setFocus((old) => (old?.row.area === area ? undefined : old))
          setRetry((old) => (old?.area === area ? undefined : old))
          return
        }
        let active: Result | null = null,
          group: Result | null = null
        try {
          active = await send(area, person.csrf, undefined, 'context')
          if (id !== serial.current) return
          const changed = session[area] && session[area]?.nonce !== active.nonce
          if (changed) {
            setFocus((f) => (f?.row.area === area ? undefined : f))
            setTrail((t) => (t.length > 1 ? [{}] : t))
          }
          if (
            (filter.area === 'all' || filter.area === area) &&
            isAllowed(area, active.current, filter.view)
          ) {
            group = await send(
              area,
              area === 'governance' ? active.nonce : person.csrf,
              active,
              'queue',
              {
                view: filter.view,
                term: filter.term,
                due_only: filter.due,
                limit: size,
                after: trail.at(-1)?.[area],
              },
            )
          }
          if (!changed && focus?.row.area === area && id === serial.current) {
            const row = focus.row
            try {
              const data = await send(
                area,
                area === 'governance' ? active.nonce : person.csrf,
                active,
                'detail',
                { case_id: row.id, revision: row.revision },
              )
              if (id === serial.current) setFocus({ row, data })
            } catch {
              if (id === serial.current) {
                setFocus(undefined)
                setFeedback('changed')
              }
            }
          }
        } catch (error) {
          // An observed revocation can rotate the entry CSRF during a parallel read.
          if (error instanceof Denied && [401, 403, 409].includes(error.status)) stale = true
          active = null
          group = null
          if (id === serial.current) setFocus((f) => (f?.row.area === area ? undefined : f))
        }
        if (id !== serial.current) return
        setSession((old) => ({ ...old, [area]: active }))
        setPages((old) => ({ ...old, [area]: group }))
        if (area === 'governance' && active && active.nonce !== person.csrf)
          setUser({ ...person, csrf: active.nonce })
      }),
    )
    if (id !== serial.current) return
    if (stale && allowRecheck) return await refresh(false)
    setWaiting(false)
  }
  const liveRefresh = useEffectEvent(refresh)
  useEffect(() => {
    let stopped = false
    let timer: number
    const poll = async () => {
      if (!document.hidden) await liveRefresh()
      if (!stopped) timer = window.setTimeout(poll, 12000)
    }
    timer = window.setTimeout(poll, 0)
    const wake = () => {
      if (!document.hidden) void liveRefresh()
    }
    const visibility = () => {
      if (document.hidden) wipe()
      else wake()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pageshow', wake)
    window.addEventListener('focus', wake)
    window.addEventListener('storage', wake)
    return () => {
      stopped = true
      invalidate()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pageshow', wake)
      window.removeEventListener('focus', wake)
      window.removeEventListener('storage', wake)
    }
  }, [filter, trail, invalidate])

  function search(next: Partial<Filter>, stack: Positions[] = [{}]) {
    serial.current++
    setWaiting(true)
    setPages({})
    setFocus(undefined)
    setFilter((old) => ({ ...old, ...next }))
    setTrail(stack)
  }

  async function execute(area: Area, action: string, body: Record<string, unknown>, row?: Row) {
    const active = session[area]
    if (!active || !user || locked.current || !user.areas.includes(area)) return
    const writes = action === 'claim' || action === 'assign'
    const lookup = action === 'receipt'
    if (writes && saved(key)) {
      setFeedback('unknown')
      return
    }
    locked.current = true
    setBusy(true)
    setFeedback(null)
    const id = ++serial.current
    try {
      if (writes) {
        const pending = check.parse({ ...body, action, area })
        sessionStorage.setItem(key, JSON.stringify(pending))
        setRetry(pending)
        setReceipt(undefined)
      }
      const reply = await send(area, user.csrf, active, action, body)
      if (serial.current !== id) return
      if (writes || lookup) {
        if (reply.receipt !== body.operation || reply.revision !== Number(body.revision) + 1)
          throw new Error('Unconfirmed receipt')
        setReceipt(reply.receipt ?? undefined)
        sessionStorage.removeItem(key)
        setRetry(undefined)
        setFeedback('saved')
      }
      if (action === 'detail' && row) {
        setFocus({ row, data: reply })
        return
      }
      if (action === 'select') {
        setSession((s) => ({ ...s, [area]: reply }))
        if (area === 'governance') setUser({ ...user, csrf: reply.nonce })
        try {
          localStorage.setItem('data-desk-change', crypto.randomUUID())
        } catch {}
      }
      search({
        view:
          action === 'claim' || (lookup && retry?.action === 'claim')
            ? 'mine'
            : action === 'select'
              ? reply.current?.endsWith('.supervisor')
                ? 'supervise'
                : 'mine'
              : filter.view,
      })
    } catch (error) {
      if (serial.current !== id) return
      setFocus(undefined)
      setPages((s) => ({ ...s, [area]: null }))
      if (lookup || (writes && (!(error instanceof Denied) || error.status >= 500))) {
        setFeedback('unknown')
      } else {
        setFeedback('changed')
        if (writes) {
          sessionStorage.removeItem(key)
          setRetry(undefined)
        }
      }
    } finally {
      setBusy(false)
      locked.current = false
      if (!document.hidden && serial.current !== id) setTrail((t) => [...t])
      else if (id === serial.current && action !== 'detail') void refresh()
    }
  }

  return {
    user,
    session,
    pages,
    filter,
    visible,
    focus,
    busy,
    waiting,
    feedback,
    more,
    trail,
    refresh: () => refresh(),
    search,
    execute,
    close: () => setFocus(undefined),
    receipt,
    pending: retry?.operation,
    retry:
      retry && session[retry.area]?.current
        ? () =>
            execute(retry.area, 'receipt', {
              operation: retry.operation,
              case_id: retry.case_id,
              revision: retry.revision,
            })
        : undefined,
    next: () => search({}, [...trail, after]),
    previous: () => search({}, trail.slice(0, -1)),
  }
}
