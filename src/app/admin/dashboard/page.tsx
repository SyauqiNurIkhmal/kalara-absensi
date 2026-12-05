import { redirect } from 'next/navigation'
import { createClient } from '@/src/lib/supabase/server'
import AdminDashboard from '@/src/components/admin-dashboard'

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

export default async function AdminDashboardPage() {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError) throw new Error(`Sesi admin gagal diverifikasi: ${authError.message}`)
  if (!user) redirect('/login')

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('full_name, role, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) throw new Error(`Profil admin gagal dimuat: ${profileError.message}`)
  if (!profile || profile.is_active !== true || (profile.role !== 'manager' && profile.role !== 'admin')) {
    redirect('/login')
  }

  const today = getWitaDate(new Date())
  const [staffResult, shiftsResult, settingsResult, attendanceResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, division, default_shift_id, bound_device_id, is_active')
      .eq('role', 'staff')
      .order('full_name'),
    supabase.from('shifts').select('id, name, start_time, end_time').order('start_time'),
    supabase
      .from('club_settings')
      .select('club_name, latitude, longitude, radius_meters, qr_interval_seconds, late_tolerance_minutes')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('attendances')
      .select('id, user_id, shift_id, attendance_date, check_in_at, check_out_at, status, late_minutes, check_in_distance_m, is_manual_entry, notes')
      .eq('attendance_date', today),
  ])

  if (staffResult.error) throw new Error(`Daftar staf gagal dimuat: ${staffResult.error.message}`)
  if (shiftsResult.error) throw new Error(`Daftar shift gagal dimuat: ${shiftsResult.error.message}`)
  if (settingsResult.error) throw new Error(`Pengaturan klub gagal dimuat: ${settingsResult.error.message}`)
  if (attendanceResult.error) throw new Error(`Absensi hari ini gagal dimuat: ${attendanceResult.error.message}`)
  if (!settingsResult.data) throw new Error('Pengaturan klub belum tersedia.')

  return (
    <AdminDashboard
      userName={profile.full_name ?? 'Pengguna'}
      today={today}
      staff={staffResult.data ?? []}
      shifts={shiftsResult.data ?? []}
      settings={settingsResult.data}
      initialAttendances={attendanceResult.data ?? []}
    />
  )
}
