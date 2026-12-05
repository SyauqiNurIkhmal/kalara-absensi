import { NextResponse } from 'next/server'
import { createClient } from '@/src/lib/supabase/server'

export async function getManagerContext() {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError) {
    console.error('Gagal memeriksa sesi admin:', authError)
    return {
      ok: false as const,
      error: NextResponse.json({ error: 'Sesi tidak dapat diverifikasi. Silakan masuk kembali.' }, { status: 401 }),
    }
  }
  if (!user) {
    return { ok: false as const, error: NextResponse.json({ error: 'Silakan masuk untuk melanjutkan.' }, { status: 401 }) }
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Gagal memeriksa peran admin:', profileError)
    return { ok: false as const, error: NextResponse.json({ error: 'Profil pengguna tidak dapat diverifikasi.' }, { status: 500 }) }
  }
  if (!profile || profile.is_active !== true || (profile.role !== 'admin' && profile.role !== 'manager')) {
    return { ok: false as const, error: NextResponse.json({ error: 'Akses hanya untuk admin atau manajer.' }, { status: 403 }) }
  }

  return { ok: true as const, supabase, user }
}
