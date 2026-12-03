import { createClient } from '@/src/lib/supabase/server'
import LogoutButton from '@/src/components/logout-button'
import { redirect } from 'next/navigation'

export const instant = false

export default async function AdminDashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', user.id)
    .maybeSingle()

  return (
    <main className="min-h-screen bg-[#F8FAFC] p-5 md:p-10">
      <div className="mx-auto max-w-5xl rounded-3xl border border-slate-200 bg-white p-7 shadow-sm md:p-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#059669]">Dashboard {profile?.role === 'manager' ? 'Manager' : 'Admin'}</p>
            <h1 className="mt-2 text-3xl font-bold text-[#0F172A]">Halo, {profile?.full_name || 'Pengguna'}!</h1>
            <p className="mt-3 text-slate-600">Panel pengelolaan absensi akan tersedia pada fase berikutnya.</p>
          </div>
          <LogoutButton compact />
        </div>
      </div>
    </main>
  )
}
