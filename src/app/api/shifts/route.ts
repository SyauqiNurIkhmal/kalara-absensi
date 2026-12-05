import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

type ShiftPayload = {
  id?: string
  name: string
  start_time: string
  end_time: string
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)
}

function isShiftPayload(value: unknown): value is ShiftPayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return (payload.id === undefined || (typeof payload.id === 'string' && payload.id.length > 0)) &&
    typeof payload.name === 'string' &&
    payload.name.trim().length > 0 &&
    payload.name.trim().length <= 100 &&
    isTime(payload.start_time) &&
    isTime(payload.end_time)
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }
  if (!isShiftPayload(body)) {
    return NextResponse.json({ error: 'Data shift tidak valid.' }, { status: 400 })
  }

  const context = await getManagerContext()
  if (!context.ok) return context.error

  const shiftData = {
    name: body.name.trim(),
    start_time: body.start_time,
    end_time: body.end_time,
  }
  const query = body.id
    ? context.supabase.from('shifts').update(shiftData).eq('id', body.id)
    : context.supabase.from('shifts').insert(shiftData)
  const { data, error } = await query.select('id, name, start_time, end_time').maybeSingle()

  if (error) {
    console.error('Gagal menyimpan shift:', error)
    return NextResponse.json({ error: 'Shift gagal disimpan.' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Shift tidak ditemukan.' }, { status: 404 })

  return NextResponse.json({ shift: data }, { status: body.id ? 200 : 201 })
}

export async function DELETE(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || typeof (body as Record<string, unknown>).id !== 'string') {
    return NextResponse.json({ error: 'ID shift tidak valid.' }, { status: 400 })
  }
  const shiftId = (body as { id: string }).id
  if (!shiftId) return NextResponse.json({ error: 'ID shift tidak valid.' }, { status: 400 })

  const context = await getManagerContext()
  if (!context.ok) return context.error

  const [profilesResult, attendanceResult] = await Promise.all([
    context.supabase.from('profiles').select('id').eq('default_shift_id', shiftId).limit(1),
    context.supabase.from('attendances').select('id').eq('shift_id', shiftId).limit(1),
  ])
  if (profilesResult.error || attendanceResult.error) {
    console.error('Gagal memeriksa penggunaan shift:', profilesResult.error ?? attendanceResult.error)
    return NextResponse.json({ error: 'Penggunaan shift tidak dapat diverifikasi.' }, { status: 500 })
  }
  if (profilesResult.data.length > 0 || attendanceResult.data.length > 0) {
    return NextResponse.json({ error: 'Shift masih digunakan karyawan atau riwayat absensi.' }, { status: 409 })
  }

  const { data, error } = await context.supabase
    .from('shifts')
    .delete()
    .eq('id', shiftId)
    .select('id')
    .maybeSingle()
  if (error) {
    console.error('Gagal menghapus shift:', error)
    return NextResponse.json({ error: 'Shift gagal dihapus.' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Shift tidak ditemukan.' }, { status: 404 })

  return NextResponse.json({ message: 'Shift berhasil dihapus.' })
}
