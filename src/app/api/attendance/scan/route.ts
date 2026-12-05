import { NextResponse } from 'next/server'
import { calculateDistanceMeters } from '@/src/lib/haversine'
import { createClient } from '@/src/lib/supabase/server'
import { verifyQrToken } from '@/src/lib/totp'

type ScanPayload = {
  token: string
  latitude: number
  longitude: number
  deviceId: string
  selectedShiftId?: string
}

function jsonResponse(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}

function getWitaDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''

  return `${value('year')}-${value('month')}-${value('day')}`
}

function isScanPayload(value: unknown): value is ScanPayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>

  return (
    typeof payload.token === 'string' &&
    typeof payload.deviceId === 'string' &&
    payload.deviceId.length > 0 &&
    typeof payload.latitude === 'number' &&
    Number.isFinite(payload.latitude) &&
    payload.latitude >= -90 &&
    payload.latitude <= 90 &&
    typeof payload.longitude === 'number' &&
    Number.isFinite(payload.longitude) &&
    payload.longitude >= -180 &&
    payload.longitude <= 180 &&
    (payload.selectedShiftId === undefined ||
      (typeof payload.selectedShiftId === 'string' && payload.selectedShiftId.length > 0))
  )
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Payload tidak valid.' }, 400)
  }

  if (!isScanPayload(body)) {
    return jsonResponse({ error: 'Data absensi tidak lengkap atau tidak valid.' }, 400)
  }

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError) {
    console.error('Gagal memeriksa sesi absensi:', authError)
    return jsonResponse({ error: 'Sesi tidak dapat diverifikasi. Silakan masuk kembali.' }, 401)
  }
  if (!user) return jsonResponse({ error: 'Silakan masuk untuk melakukan absensi.' }, 401)

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('full_name, role, is_active, default_shift_id, bound_device_id')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Gagal mengambil profil absensi:', profileError)
    return jsonResponse({ error: 'Profil karyawan tidak dapat dimuat.' }, 500)
  }
  if (!profile || profile.is_active !== true || profile.role !== 'staff') {
    return jsonResponse({ error: 'Akun ini tidak memiliki akses absensi karyawan.' }, 403)
  }
  if (profile.bound_device_id === null) {
    const { data: boundDeviceProfile, error: boundDeviceError } = await supabase
      .from('profiles')
      .select('id')
      .eq('bound_device_id', body.deviceId)
      .neq('id', user.id)
      .maybeSingle()

    if (boundDeviceError) {
      console.error('Gagal memeriksa pendaftaran perangkat absensi:', boundDeviceError)
      return jsonResponse({ error: 'Status perangkat tidak dapat diverifikasi.' }, 500)
    }
    if (boundDeviceProfile) {
      return jsonResponse({
        error: 'Perangkat HP ini sudah terdaftar untuk akun staf lain. Tidak dapat digunakan bergantian.',
      }, 403)
    }

    const { data: boundProfile, error: bindError } = await supabase
      .from('profiles')
      .update({ bound_device_id: body.deviceId })
      .eq('id', user.id)
      .is('bound_device_id', null)
      .select('bound_device_id')
      .maybeSingle()

    if (bindError) {
      console.error('Gagal mendaftarkan perangkat absensi:', bindError)
      return jsonResponse({ error: 'Perangkat tidak dapat didaftarkan. Silakan coba lagi.' }, 500)
    }

    if (!boundProfile) {
      const { data: currentProfile, error: currentProfileError } = await supabase
        .from('profiles')
        .select('bound_device_id')
        .eq('id', user.id)
        .maybeSingle()

      if (currentProfileError) {
        console.error('Gagal memverifikasi perangkat absensi:', currentProfileError)
        return jsonResponse({ error: 'Status perangkat tidak dapat diverifikasi.' }, 500)
      }
      if (currentProfile?.bound_device_id === null || !currentProfile) {
        return jsonResponse({ error: 'Perangkat tidak dapat didaftarkan. Silakan coba lagi.' }, 500)
      }
      if (currentProfile.bound_device_id !== body.deviceId) {
        return jsonResponse({
          error: 'Akun ini sudah terdaftar di perangkat HP lain. Hubungi admin untuk reset perangkat.',
        }, 403)
      }
    }
  } else if (profile.bound_device_id !== body.deviceId) {
    return jsonResponse({
      error: 'Akun ini sudah terdaftar di perangkat HP lain. Hubungi admin untuk reset perangkat.',
    }, 403)
  }

  if (!verifyQrToken(body.token)) {
    return jsonResponse({
      error: 'Kode QR sudah kadaluarsa atau tidak valid. Silakan scan ulang kode terbaru di layar kasir.',
    }, 400)
  }

  const { data: settings, error: settingsError } = await supabase
    .from('club_settings')
    .select('latitude, longitude, radius_meters, late_tolerance_minutes')
    .limit(1)
    .maybeSingle()

  if (settingsError) {
    console.error('Gagal mengambil pengaturan lokasi klub:', settingsError)
    return jsonResponse({ error: 'Pengaturan lokasi klub tidak dapat dimuat.' }, 500)
  }
  if (
    !settings ||
    typeof settings.latitude !== 'number' ||
    typeof settings.longitude !== 'number' ||
    typeof settings.radius_meters !== 'number' ||
    typeof settings.late_tolerance_minutes !== 'number'
  ) {
    return jsonResponse({ error: 'Pengaturan lokasi klub belum lengkap. Hubungi admin.' }, 500)
  }

  const distanceMeters = calculateDistanceMeters(
    body.latitude,
    body.longitude,
    settings.latitude,
    settings.longitude,
  )
  if (distanceMeters > settings.radius_meters) {
    return jsonResponse({
      error: `Anda berada di luar area Kalara Padel Club (Jarak: ${distanceMeters}m, Maksimal: ${settings.radius_meters}m).`,
    }, 400)
  }

  const now = new Date()
  const attendanceDate = getWitaDate(now)
  const { data: attendance, error: attendanceError } = await supabase
    .from('attendances')
    .select('id, check_in_at, check_out_at, status, late_minutes')
    .eq('user_id', user.id)
    .eq('attendance_date', attendanceDate)
    .maybeSingle()

  if (attendanceError) {
    console.error('Gagal memeriksa absensi hari ini:', attendanceError)
    return jsonResponse({ error: 'Data absensi hari ini tidak dapat dimuat.' }, 500)
  }

  if (!attendance) {
    const shiftId = body.selectedShiftId ?? profile.default_shift_id
    if (!shiftId) return jsonResponse({ error: 'Shift Anda belum diatur. Hubungi admin.' }, 400)

    const { data: shift, error: shiftError } = await supabase
      .from('shifts')
      .select('id, name, start_time')
      .eq('id', shiftId)
      .maybeSingle()

    if (shiftError) {
      console.error('Gagal mengambil shift absensi:', shiftError)
      return jsonResponse({ error: 'Data shift tidak dapat dimuat.' }, 500)
    }
    if (!shift) {
      return jsonResponse({
        error: body.selectedShiftId
          ? 'Shift yang dipilih tidak ditemukan. Pilih shift lain dan coba lagi.'
          : 'Shift Anda tidak ditemukan. Hubungi admin.',
      }, 400)
    }

    const startTime = String(shift.start_time).slice(0, 8)
    const shiftStart = new Date(`${attendanceDate}T${startTime}+08:00`)
    if (Number.isNaN(shiftStart.getTime())) {
      return jsonResponse({ error: 'Jam mulai shift tidak valid. Hubungi admin.' }, 500)
    }

    const lateMinutes = Math.max(0, Math.floor((now.getTime() - shiftStart.getTime()) / 60_000))
    const toleranceEndsAt = shiftStart.getTime() + settings.late_tolerance_minutes * 60_000
    const status = now.getTime() > toleranceEndsAt ? 'late' : 'on_time'
    const { data: createdAttendance, error: insertError } = await supabase
      .from('attendances')
      .insert({
        user_id: user.id,
        shift_id: shift.id,
        attendance_date: attendanceDate,
        check_in_at: now.toISOString(),
        status,
        late_minutes: status === 'late' ? lateMinutes : 0,
        check_in_distance_m: distanceMeters,
      })
      .select('id, check_in_at, check_out_at, status, late_minutes, check_in_distance_m')
      .single()

    if (insertError) {
      console.error('Gagal menyimpan check-in:', insertError)
      return jsonResponse({ error: 'Check-In gagal disimpan. Silakan coba lagi.' }, 500)
    }

    return jsonResponse({ message: 'Check-In berhasil dicatat.', attendance: createdAttendance })
  }

  if (attendance.check_out_at) {
    return jsonResponse({ error: 'Absensi hari ini (Check-In & Check-Out) sudah lengkap.' }, 400)
  }

  const checkInTime = new Date(attendance.check_in_at).getTime()
  if (now.getTime() - checkInTime < 5 * 60_000) {
    return jsonResponse({
      error: 'Anda baru saja melakukan Check-In. Tunggu minimal 5 menit untuk Check-Out.',
    }, 400)
  }

  const { data: updatedAttendance, error: checkoutError } = await supabase
    .from('attendances')
    .update({ check_out_at: now.toISOString() })
    .eq('id', attendance.id)
    .eq('user_id', user.id)
    .is('check_out_at', null)
    .select('id, check_in_at, check_out_at, status, late_minutes, check_in_distance_m')
    .maybeSingle()

  if (checkoutError) {
    console.error('Gagal menyimpan check-out:', checkoutError)
    return jsonResponse({ error: 'Check-Out gagal disimpan. Silakan coba lagi.' }, 500)
  }
  if (!updatedAttendance) {
    return jsonResponse({ error: 'Absensi hari ini (Check-In & Check-Out) sudah lengkap.' }, 400)
  }

  return jsonResponse({ message: 'Check-Out berhasil dicatat.', attendance: updatedAttendance })
}
