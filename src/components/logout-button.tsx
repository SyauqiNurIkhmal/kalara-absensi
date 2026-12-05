'use client'

import { createClient } from '@/src/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'

export default function LogoutButton({ compact = false }: { compact?: boolean }) {
  const supabase = createClient()
  const router = useRouter()

  async function logout() {
    await supabase.auth.signOut()
    router.replace('/login')
    router.refresh()
  }

  return (
    <button onClick={logout} className={compact
      ? 'flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-[#FAF9F6]'
      : 'flex h-11 items-center justify-center gap-2 rounded-xl bg-[#111315] px-5 font-bold text-white hover:bg-zinc-800'}>
      <LogOut size={17} />
      Keluar
    </button>
  )
}
