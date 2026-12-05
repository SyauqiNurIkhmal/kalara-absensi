import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

type ClubSettingsPayload = {
  club_name: string
  latitude: number
  longitude: number
  radius_meters: number
  qr_interval_seconds: number
  late_tolerance_minutes: number
}

function isPayload(value: unknown): value is ClubSettingsPayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.club_name === 'string' && payload.club_name.trim().length > 0 &&
    payload.club_name.trim().length <= 120 &&
    typeof payload.latitude === 'number' && Number.isFinite(payload.latitude) && payload.latitude >= -90 && payload.latitude <= 90 &&
    typeof payload.longitude === 'number' && Number.isFinite(payload.longitude) && payload.longitude >= -180 && payload.longitude <= 180 &&
    typeof payload.radius_meters === 'number' && Number.isFinite(payload.radius_meters) && payload.radius_meters > 0 &&
    Number.isInteger(payload.qr_interval_seconds) && Number(payload.qr_interval_seconds) > 0 &&
    Number.isInteger(payload.late_tolerance_minutes) && Number(payload.late_tolerance_minutes) >= 0
}

export async function PUT(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }
  if (!isPayload(body)) {
    return NextResponse.json({ error: 'Pengaturan klub tidak valid.' }, { status: 400 })
  }

  const context = await getManagerContext()
  if (!context.ok) return context.error
  const { supabase } = context

  const { data: settings, error: settingsError } = await supabase
    .from('club_settings')
    .select('id')
    .limit(1)
    .maybeSingle()

  if (settingsError) {
    console.error('Gagal mengambil pengaturan klub:', settingsError)
    return NextResponse.json({ error: 'Pengaturan klub tidak dapat dimuat.' }, { status: 500 })
  }
  if (!settings) return NextResponse.json({ error: 'Data pengaturan klub belum tersedia.' }, { status: 404 })

  const { error } = await supabase
    .from('club_settings')
    .update({
      club_name: body.club_name.trim(),
      latitude: body.latitude,
      longitude: body.longitude,
      radius_meters: body.radius_meters,
      qr_interval_seconds: body.qr_interval_seconds,
      late_tolerance_minutes: body.late_tolerance_minutes,
    })
    .eq('id', settings.id)

  if (error) {
    console.error('Gagal menyimpan pengaturan klub:', error)
    return NextResponse.json({ error: 'Pengaturan klub gagal disimpan.' }, { status: 500 })
  }

  return NextResponse.json({ message: 'Pengaturan klub berhasil disimpan.' })
}
