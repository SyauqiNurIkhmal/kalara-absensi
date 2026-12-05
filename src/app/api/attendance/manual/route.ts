import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

const statuses = ['on_time', 'late', 'excused', 'absent'] as const
type AttendanceStatus = (typeof statuses)[number]

type ManualAttendancePayload = {
  userId: string
  attendanceDate: string
  checkInTime: string | null
  checkOutTime: string | null
  status: AttendanceStatus
  notes: string
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function isTime(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value))
}

function toWitaTimestamp(date: string, time: string) {
  return new Date(`${date}T${time}:00+08:00`)
}

function jsonResponse(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}

function isPayload(value: unknown): value is ManualAttendancePayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.userId === 'string' && payload.userId.length > 0 &&
    typeof payload.attendanceDate === 'string' && isDate(payload.attendanceDate) &&
    isTime(payload.checkInTime) && isTime(payload.checkOutTime) &&
    typeof payload.status === 'string' && statuses.includes(payload.status as AttendanceStatus) &&
    typeof payload.notes === 'string' && payload.notes.trim().length > 0 && payload.notes.trim().length <= 1000
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Payload tidak valid.' }, 400)
  }

  if (!isPayload(body)) {
    return jsonResponse({ error: 'Data absensi tidak lengkap atau tidak valid. Catatan wajib diisi.' }, 400)
  }

  const context = await getManagerContext()
  if (!context.ok) return context.error
  const { supabase } = context

  const now = new Date()
  if (new Date(`${body.attendanceDate}T00:00:00+08:00`).getTime() > now.getTime()) {
    return jsonResponse({ error: 'Tanggal absensi tidak boleh di masa depan.' }, 400)
  }

  const { data: staff, error: staffError } = await supabase
    .from('profiles')
    .select('role, default_shift_id')
    .eq('id', body.userId)
    .maybeSingle()

  if (staffError) {
    console.error('Gagal memeriksa profil untuk absensi manual:', staffError)
    return jsonResponse({ error: 'Profil staf tidak dapat dimuat.' }, 500)
  }
  if (!staff || staff.role !== 'staff') {
    return jsonResponse({ error: 'Absensi manual hanya dapat dibuat untuk akun staf.' }, 404)
  }
  if (!staff.default_shift_id) {
    return jsonResponse({ error: 'Shift staf belum ditentukan. Atur shift terlebih dahulu.' }, 400)
  }

  const checkInAt = body.checkInTime ? toWitaTimestamp(body.attendanceDate, body.checkInTime) : null
  const checkOutAt = body.checkOutTime ? toWitaTimestamp(body.attendanceDate, body.checkOutTime) : null
  if ((checkInAt && checkInAt.getTime() > now.getTime()) || (checkOutAt && checkOutAt.getTime() > now.getTime())) {
    return jsonResponse({ error: 'Jam absensi tidak boleh melebihi waktu server saat ini.' }, 400)
  }
  if (checkOutAt && (!checkInAt || checkOutAt.getTime() <= checkInAt.getTime())) {
    return jsonResponse({ error: 'Jam pulang harus setelah jam masuk.' }, 400)
  }
  if ((body.status === 'on_time' || body.status === 'late') && !checkInAt) {
    return jsonResponse({ error: 'Jam masuk wajib diisi untuk status hadir.' }, 400)
  }

  const { data: existing, error: existingError } = await supabase
    .from('attendances')
    .select('id, shift_id')
    .eq('user_id', body.userId)
    .eq('attendance_date', body.attendanceDate)
    .maybeSingle()

  if (existingError) {
    console.error('Gagal memeriksa absensi yang akan dikoreksi:', existingError)
    return jsonResponse({ error: 'Data absensi tidak dapat diperiksa.' }, 500)
  }

  const shiftId = existing?.shift_id ?? staff.default_shift_id
  const { data: shift, error: shiftError } = await supabase
    .from('shifts')
    .select('start_time')
    .eq('id', shiftId)
    .maybeSingle()

  if (shiftError) {
    console.error('Gagal mengambil shift staf untuk absensi manual:', shiftError)
    return jsonResponse({ error: 'Shift staf tidak dapat dimuat.' }, 500)
  }
  if (!shift) return jsonResponse({ error: 'Shift staf tidak ditemukan.' }, 400)

  const shiftStart = toWitaTimestamp(body.attendanceDate, String(shift.start_time).slice(0, 5))
  const lateMinutes = body.status === 'late' && checkInAt
    ? Math.max(0, Math.floor((checkInAt.getTime() - shiftStart.getTime()) / 60_000))
    : 0

  const values = {
    user_id: body.userId,
    shift_id: shiftId,
    attendance_date: body.attendanceDate,
    check_in_at: checkInAt?.toISOString() ?? null,
    check_out_at: checkOutAt?.toISOString() ?? null,
    status: body.status,
    late_minutes: lateMinutes,
    is_manual_entry: true,
    notes: body.notes.trim(),
  }

  const result = existing
    ? await supabase.from('attendances').update(values).eq('id', existing.id).select().single()
    : await supabase.from('attendances').insert(values).select().single()

  if (result.error) {
    console.error('Gagal menyimpan absensi manual:', result.error)
    return jsonResponse({ error: 'Absensi manual gagal disimpan.' }, 500)
  }

  return jsonResponse({ attendance: result.data })
}
