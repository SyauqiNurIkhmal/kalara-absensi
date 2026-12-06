'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/src/lib/supabase/client'
import { Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'

function getRoleDestination(role: string) {
  return role === 'manager' || role === 'admin'
    ? '/admin/dashboard'
    : role === 'kiosk'
      ? '/kiosk'
      : '/staff'
}

export default function LoginPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const redirectByRole = useCallback((role: string) => {
    router.replace(getRoleDestination(role))
    router.refresh()
  }, [router])

  useEffect(() => {
    let active = true
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!active || !user) return
      const { data: profile } = await supabase.from('profiles').select('role, is_active').eq('id', user.id).maybeSingle()
      if (profile?.is_active) redirectByRole(profile.role)
    })
    return () => { active = false }
  }, [redirectByRole, supabase])

  async function submitLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')

    const normalizedUsername = username.toLowerCase().replace(/\s/g, '')
    const email = normalizedUsername.includes('@')
      ? normalizedUsername
      : `${normalizedUsername}@kalara.local`
    const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
    if (signInError || !data.user) {
      setError(signInError ? `Gagal masuk: ${signInError.message}` : 'Gagal masuk. Silakan coba lagi.')
      setLoading(false)
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', data.user.id)
      .maybeSingle()

    if (profileError) {
      setError('Gagal memuat profil pengguna. Silakan coba lagi.')
      await supabase.auth.signOut()
      setLoading(false)
      return
    }

    if (!profile) {
      setError('Profil pengguna tidak ditemukan. Silakan hubungi admin.')
      await supabase.auth.signOut()
      setLoading(false)
      return
    }

    if (!profile.is_active) {
      setError('Akun Anda belum aktif. Silakan hubungi manajer.')
      await supabase.auth.signOut()
      setLoading(false)
      return
    }

    await new Promise((resolve) => setTimeout(resolve, 150))
    window.location.assign(getRoleDestination(profile.role))
  }

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-5 py-8 flex items-center justify-center">
      <section className="w-full max-w-md rounded-xl border border-stone-200 border-t-2 border-t-[#111315] bg-white p-7 sm:p-10">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-xl bg-[#111315] text-white">
            <LockKeyhole size={28} />
          </div>
          <h1 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#111315]">Kalara Padel Club</h1>
          <p className="mt-2 text-sm text-stone-500">Akses sistem absensi</p>
        </div>

        <form onSubmit={submitLogin} className="space-y-5">
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          <label className="block text-sm font-semibold text-[#111315]">
            Username
            <div className="mt-2 flex items-center rounded-xl border border-stone-200 bg-white px-3 focus-within:border-[#111315] focus-within:ring-2 focus-within:ring-stone-200">
              <UserRound size={18} className="text-stone-400" />
              <input type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" value={username} onChange={(e) => setUsername(e.target.value)} className="h-12 w-full bg-transparent px-3 outline-none" placeholder="Masukkan username" />
            </div>
          </label>
          <label className="block text-sm font-semibold text-[#111315]">
            Password
            <div className="mt-2 flex items-center rounded-xl border border-stone-200 bg-white px-3 focus-within:border-[#111315] focus-within:ring-2 focus-within:ring-stone-200">
              <LockKeyhole size={18} className="text-stone-400" />
              <input type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 w-full bg-transparent px-3 outline-none" placeholder="Masukkan password" />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'} className="text-stone-400">
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </label>
          <button type="submit" disabled={loading} className="min-h-12 w-full rounded-xl bg-[#111315] font-bold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? 'Sedang masuk...' : 'Masuk'}
          </button>
        </form>
      </section>
    </main>
  )
}
