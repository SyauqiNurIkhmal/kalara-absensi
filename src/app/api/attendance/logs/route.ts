import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

function validDate(value: string | null) {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export async function GET(request: Request) {
  const context = await getManagerContext()
  if (!context.ok) return context.error
  const { supabase } = context

  const params = new URL(request.url).searchParams
  const date = params.get('date')
  const from = params.get('from')
  const to = params.get('to')
  if (date ? !validDate(date) : !validDate(from) || !validDate(to) || (from && to && from > to)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
  }

  let query = supabase
    .from('attendances')
    .select('id, user_id, shift_id, attendance_date, check_in_at, check_out_at, status, late_minutes, check_in_distance_m, is_manual_entry, notes')
    .order('attendance_date', { ascending: true })

  if (date) {
    query = query.eq('attendance_date', date)
  } else {
    query = query.gte('attendance_date', from!).lte('attendance_date', to!)
  }

  const { data, error } = await query
  if (error) {
    console.error('Gagal memuat laporan absensi:', error)
    return NextResponse.json({ error: 'Laporan absensi tidak dapat dimuat.' }, { status: 500 })
  }

  return NextResponse.json({ attendances: data ?? [] }, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}
