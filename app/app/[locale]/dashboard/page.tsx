import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { serverEnv } from '@/env/server'
import { DataDesk, parseIdentity } from '@/features/data-desk'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const name = 'sunmoonai_knowbase_admin_sid'
  const sid = (await cookies()).get(name)?.value
  if (!sid) redirect('/' + locale + '/login')
  const response = await fetch(
    new URL('/api/auth/admin/data-desk/entry', serverEnv.BACKEND_INTERNAL_URL),
    {
      headers: { cookie: name + '=' + sid },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    },
  )
  if (response.status === 401) redirect('/' + locale + '/login')
  if (!response.ok) throw new Error('Unable to validate management login')
  const user = parseIdentity(await response.json())
  return <DataDesk key={user.actor} locale={locale} initial={user} />
}
