import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

type EmployeeUpdate = {
  userId: string
  division: string
  defaultShiftId: string | null
  isActive: boolean
}

function isPayload(value: unknown): value is EmployeeUpdate {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.userId === 'string' && payload.userId.length > 0 &&
    typeof payload.division === 'string' && payload.division.trim().length <= 100 &&
    (typeof payload.defaultShiftId === 'string' || payload.defaultShiftId === null) &&
    typeof payload.isActive === 'boolean'
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }
  if (!isPayload(body)) {
    return NextResponse.json({ error: 'Perubahan data staf tidak valid.' }, { status: 400 })
  }

  const context = await getManagerContext()
  if (!context.ok) return context.error
  const { supabase } = context

  if (body.defaultShiftId) {
    const { data: shift, error: shiftError } = await supabase
      .from('shifts')
      .select('id')
      .eq('id', body.defaultShiftId)
      .maybeSingle()
    if (shiftError) {
      console.error('Gagal memeriksa shift staf:', shiftError)
      return NextResponse.json({ error: 'Shift tidak dapat diverifikasi.' }, { status: 500 })
    }
    if (!shift) return NextResponse.json({ error: 'Shift tidak ditemukan.' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({
      division: body.division.trim() || null,
      default_shift_id: body.defaultShiftId,
      is_active: body.isActive,
    })
    .eq('id', body.userId)
    .eq('role', 'staff')
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('Gagal memperbarui profil staf:', error)
    return NextResponse.json({ error: 'Data staf gagal diperbarui.' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Akun staf tidak ditemukan.' }, { status: 404 })

  return NextResponse.json({ message: 'Data staf berhasil diperbarui.' })
}
