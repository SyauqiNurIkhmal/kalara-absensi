import { createClient } from '@/src/lib/supabase/server'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import StaffAttendance from '@/src/components/staff-attendance'

export const instant = false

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

export default async function StaffPage() {
  await connection()

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('full_name, role, division, is_active, default_shift_id, bound_device_id')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) throw new Error(`Profil karyawan gagal dimuat: ${profileError.message}`)
  if (!profile || profile.role !== 'staff' || profile.is_active !== true) redirect('/login')

  const shiftQuery = profile.default_shift_id
    ? supabase
        .from('shifts')
        .select('id, name, start_time, end_time')
        .eq('id', profile.default_shift_id)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null })
  const today = getWitaDate(new Date())
  const monthStart = `${today.slice(0, 7)}-01`

  const [shiftResult, todayResult, historyResult] = await Promise.all([
    shiftQuery,
    supabase
      .from('attendances')
      .select('id, attendance_date, check_in_at, check_out_at, status, late_minutes, check_in_distance_m')
      .eq('user_id', user.id)
      .eq('attendance_date', today)
      .maybeSingle(),
    supabase
      .from('attendances')
      .select('id, attendance_date, check_in_at, check_out_at, status, late_minutes, check_in_distance_m')
      .eq('user_id', user.id)
      .gte('attendance_date', monthStart)
      .lte('attendance_date', today)
      .order('attendance_date', { ascending: false }),
  ])

  if (shiftResult.error) throw new Error(`Shift karyawan gagal dimuat: ${shiftResult.error.message}`)
  if (todayResult.error) throw new Error(`Absensi hari ini gagal dimuat: ${todayResult.error.message}`)
  if (historyResult.error) throw new Error(`Riwayat absensi gagal dimuat: ${historyResult.error.message}`)

  return (
    <StaffAttendance
      today={today}
      profile={{
        fullName: profile.full_name ?? 'Karyawan',
        division: profile.division,
        boundDeviceId: profile.bound_device_id,
      }}
      shift={shiftResult.data}
      todayAttendance={todayResult.data}
      history={historyResult.data ?? []}
    />
  )
}
