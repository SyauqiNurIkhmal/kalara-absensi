import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

type EmployeeCreatePayload = {
  fullName: string
  username: string
  password: string
  role: 'staff' | 'admin' | 'kiosk'
  division: string
  defaultShiftId: string | null
}

function isPayload(value: unknown): value is EmployeeCreatePayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.fullName === 'string' &&
    payload.fullName.trim().length > 0 &&
    payload.fullName.trim().length <= 120 &&
    typeof payload.username === 'string' &&
    /^[a-zA-Z0-9._-]{1,50}$/.test(payload.username.trim()) &&
    typeof payload.password === 'string' &&
    payload.password.length >= 6 &&
    (payload.role === 'staff' || payload.role === 'admin' || payload.role === 'kiosk') &&
    typeof payload.division === 'string' &&
    payload.division.trim().length <= 100 &&
    (typeof payload.defaultShiftId === 'string' || payload.defaultShiftId === null)
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }
  if (!isPayload(body)) {
    return NextResponse.json({ error: 'Data karyawan tidak valid.' }, { status: 400 })
  }

  const context = await getManagerContext()
  if (!context.ok) return context.error

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Konfigurasi Supabase service role belum tersedia.')
    return NextResponse.json({ error: 'Layanan pembuatan akun belum dikonfigurasi.' }, { status: 500 })
  }

  if (body.defaultShiftId) {
    const { data: shift, error: shiftError } = await context.supabase
      .from('shifts')
      .select('id')
      .eq('id', body.defaultShiftId)
      .maybeSingle()
    if (shiftError) {
      console.error('Gagal memeriksa shift karyawan:', shiftError)
      return NextResponse.json({ error: 'Shift tidak dapat diverifikasi.' }, { status: 500 })
    }
    if (!shift) return NextResponse.json({ error: 'Shift tidak ditemukan.' }, { status: 400 })
  }

  const serviceClient = createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const username = body.username.trim().toLowerCase()
  const { data: authData, error: authError } = await serviceClient.auth.admin.createUser({
    email: `${username}@kalara.local`,
    password: body.password,
    email_confirm: true,
    user_metadata: { full_name: body.fullName.trim() },
  })

  if (authError || !authData.user) {
    console.error('Gagal membuat akun autentikasi karyawan:', authError)
    return NextResponse.json({ error: 'Akun gagal dibuat. Periksa username dan coba lagi.' }, { status: 400 })
  }

  const { error: profileError } = await serviceClient.from('profiles').upsert({
    id: authData.user.id,
    full_name: body.fullName.trim(),
    role: body.role,
    division: body.division.trim() || null,
    default_shift_id: body.defaultShiftId,
    is_active: true,
  })

  if (profileError) {
    console.error('Gagal menyimpan profil karyawan:', profileError)
    const { error: rollbackError } = await serviceClient.auth.admin.deleteUser(authData.user.id)
    if (rollbackError) {
      console.error('Gagal membatalkan akun autentikasi karyawan:', rollbackError)
      return NextResponse.json({ error: 'Profil gagal disimpan dan akun autentikasi perlu diperiksa.' }, { status: 500 })
    }
    return NextResponse.json({ error: 'Profil karyawan gagal disimpan.' }, { status: 500 })
  }

  return NextResponse.json({
    employee: {
      id: authData.user.id,
      full_name: body.fullName.trim(),
      division: body.division.trim() || null,
      default_shift_id: body.defaultShiftId,
      bound_device_id: null,
      is_active: true,
    },
  }, { status: 201 })
}
