'use client'

import { useState } from 'react'
import * as XLSX from 'xlsx'
import {
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Download,
  Laptop,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import LogoutButton from '@/src/components/logout-button'

type AttendanceStatus = 'on_time' | 'late' | 'excused' | 'absent'

type AttendanceRecord = {
  id: string
  user_id: string
  shift_id: string | null
  attendance_date: string
  check_in_at: string | null
  check_out_at: string | null
  status: AttendanceStatus
  late_minutes: number | null
  check_in_distance_m: number | null
  is_manual_entry: boolean
  notes: string | null
}

type StaffProfile = {
  id: string
  full_name: string | null
  division: string | null
  default_shift_id: string | null
  bound_device_id: string | null
  is_active: boolean
}

type Shift = {
  id: string
  name: string
  start_time: string
  end_time: string
}

type ClubSettings = {
  club_name: string
  latitude: number
  longitude: number
  radius_meters: number
  qr_interval_seconds: number
  late_tolerance_minutes: number
}

type Props = {
  userName: string
  today: string
  staff: StaffProfile[]
  shifts: Shift[]
  settings: ClubSettings
  initialAttendances: AttendanceRecord[]
}

type Tab = 'attendance' | 'employees' | 'settings'

const inputClass = 'mt-1 h-11 w-full rounded-lg border border-stone-200 bg-white px-3 text-sm text-[#111315] outline-none focus:border-[#111315] focus:ring-2 focus:ring-stone-200'
const labelClass = 'block text-sm font-medium text-stone-700'
const primaryButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#111315] px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60'
const secondaryButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-[#FAF9F6] disabled:cursor-not-allowed disabled:opacity-60'

function displayTime(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}

function inputTime(value: string | null) {
  if (!value) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}

function statusLabel(status: AttendanceStatus | null) {
  if (status === 'on_time') return 'Tepat Waktu'
  if (status === 'late') return 'Terlambat'
  if (status === 'excused') return 'Izin'
  if (status === 'absent') return 'Belum Hadir'
  return 'Belum Hadir'
}

function statusClass(status: AttendanceStatus | null) {
  if (status === 'on_time') return 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'
  if (status === 'late') return 'border-amber-200 bg-amber-50 text-amber-900'
  if (status === 'excused') return 'border-stone-200 bg-stone-100 text-stone-700'
  return 'border-stone-200 bg-stone-100 text-stone-700'
}

async function responseError(response: Response) {
  const data = await response.json().catch(() => null) as { error?: string } | null
  return data?.error ?? 'Permintaan gagal diproses.'
}

export default function AdminDashboard({
  userName,
  today,
  staff: initialStaff,
  shifts: initialShifts,
  settings: initialSettings,
  initialAttendances,
}: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('attendance')
  const [staff, setStaff] = useState(initialStaff)
  const [shifts, setShifts] = useState(initialShifts)
  const [settings, setSettings] = useState(initialSettings)
  const [attendances, setAttendances] = useState(initialAttendances)
  const [todayAttendances, setTodayAttendances] = useState(initialAttendances)
  const [selectedDate, setSelectedDate] = useState(today)
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [loadingDate, setLoadingDate] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [messageError, setMessageError] = useState(false)
  const [editingAttendance, setEditingAttendance] = useState<StaffProfile | null>(null)
  const [manualForm, setManualForm] = useState({
    checkInTime: '',
    checkOutTime: '',
    status: 'on_time' as AttendanceStatus,
    notes: '',
  })
  const [exportMonth, setExportMonth] = useState(today.slice(0, 7))
  const [exportScope, setExportScope] = useState<'date' | 'month'>('date')
  const [employeeModalOpen, setEmployeeModalOpen] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [employeeForm, setEmployeeForm] = useState({
    fullName: '',
    username: '',
    password: '',
    role: 'staff' as 'staff' | 'admin' | 'kiosk',
    division: '',
    defaultShiftId: '',
  })
  const [shiftModalOpen, setShiftModalOpen] = useState(false)
  const [shiftForm, setShiftForm] = useState<{
    id: string | null
    name: string
    start_time: string
    end_time: string
  }>({ id: null, name: '', start_time: '', end_time: '' })

  const activeStaff = staff.filter((person) => person.is_active)
  const attendanceByUser = new Map(attendances.map((record) => [record.user_id, record]))
  const todayByUser = new Map(todayAttendances.map((record) => [record.user_id, record]))
  const stats = {
    total: activeStaff.length,
    onTime: activeStaff.filter((person) => todayByUser.get(person.id)?.status === 'on_time').length,
    late: activeStaff.filter((person) => todayByUser.get(person.id)?.status === 'late').length,
    absent: activeStaff.filter((person) => {
      const attendance = todayByUser.get(person.id)
      return !attendance || attendance.status === 'absent'
    }).length,
  }

  const filteredStaff = activeStaff.filter((person) => {
    const nameMatches = (person.full_name ?? '').toLocaleLowerCase('id-ID').includes(search.toLocaleLowerCase('id-ID'))
    const attendance = attendanceByUser.get(person.id)
    const statusMatches = statusFilter === 'all' ||
      (statusFilter === 'on_time' && attendance?.status === 'on_time') ||
      (statusFilter === 'late' && attendance?.status === 'late') ||
      (statusFilter === 'absent' && (!attendance || attendance.status === 'absent'))
    return nameMatches && statusMatches
  })

  async function loadDate(date: string) {
    setSelectedDate(date)
    if (date === today) {
      setAttendances(initialAttendances)
      setMessage('')
      return
    }

    setLoadingDate(true)
    setMessage('')
    try {
      const response = await fetch(`/api/attendance/logs?date=${encodeURIComponent(date)}`, { cache: 'no-store' })
      if (!response.ok) throw new Error(await responseError(response))
      const data = await response.json() as { attendances: AttendanceRecord[] }
      setAttendances(data.attendances)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Laporan gagal dimuat.')
      setMessageError(true)
      setAttendances([])
    } finally {
      setLoadingDate(false)
    }
  }

  function openManualForm(person: StaffProfile) {
    const record = attendanceByUser.get(person.id)
    setEditingAttendance(person)
    setManualForm({
      checkInTime: inputTime(record?.check_in_at ?? null),
      checkOutTime: inputTime(record?.check_out_at ?? null),
      status: record?.status ?? 'on_time',
      notes: record?.notes ?? '',
    })
    setMessage('')
  }

  async function saveManualAttendance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingAttendance) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/attendance/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: editingAttendance.id,
          attendanceDate: selectedDate,
          checkInTime: manualForm.checkInTime || null,
          checkOutTime: manualForm.checkOutTime || null,
          status: manualForm.status,
          notes: manualForm.notes,
        }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      const data = await response.json() as { attendance: AttendanceRecord }
      setAttendances((current) => [
        ...current.filter((record) => record.user_id !== data.attendance.user_id),
        data.attendance,
      ])
      if (selectedDate === today) {
        setTodayAttendances((current) => [
          ...current.filter((record) => record.user_id !== data.attendance.user_id),
          data.attendance,
        ])
      }
      setEditingAttendance(null)
      setMessage('Absensi berhasil disimpan.')
      setMessageError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Absensi gagal disimpan.')
      setMessageError(true)
    } finally {
      setSaving(false)
    }
  }

  async function exportExcel() {
    setSaving(true)
    setMessage('')
    try {
      let exportRows: AttendanceRecord[]
      if (exportScope === 'month') {
        const [yearText, monthText] = exportMonth.split('-')
        const year = Number(yearText)
        const month = Number(monthText)
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
        const from = `${exportMonth}-01`
        const to = `${exportMonth}-${String(lastDay).padStart(2, '0')}`
        const response = await fetch(`/api/attendance/logs?from=${from}&to=${to}`, { cache: 'no-store' })
        if (!response.ok) throw new Error(await responseError(response))
        const data = await response.json() as { attendances: AttendanceRecord[] }
        exportRows = data.attendances
      } else {
        exportRows = activeStaff.map((person) => attendanceByUser.get(person.id)).filter((row): row is AttendanceRecord => Boolean(row))
      }

      const rows = exportRows.map((record) => {
        const person = staff.find((item) => item.id === record.user_id)
        const shift = shifts.find((item) => item.id === record.shift_id)
        return {
          Tanggal: record.attendance_date,
          Nama: person?.full_name ?? '—',
          Divisi: person?.division ?? '—',
          Shift: shift?.name ?? '—',
          'Jam Masuk (WITA)': displayTime(record.check_in_at),
          'Jam Pulang (WITA)': displayTime(record.check_out_at),
          'Jarak GPS (m)': record.check_in_distance_m ?? '',
          Status: statusLabel(record.status),
          'Menit Terlambat': record.late_minutes ?? 0,
          Manual: record.is_manual_entry ? 'Ya' : 'Tidak',
          Catatan: record.notes ?? '',
        }
      })
      const worksheet = XLSX.utils.json_to_sheet(rows)
      worksheet['!cols'] = [
        { wch: 13 }, { wch: 24 }, { wch: 18 }, { wch: 18 }, { wch: 18 },
        { wch: 18 }, { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 32 },
      ]
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Absensi')
      const suffix = exportScope === 'month' ? exportMonth : selectedDate
      XLSX.writeFile(workbook, `laporan-absensi-kalara-${suffix}.xlsx`)
      setMessage('Laporan Excel berhasil dibuat.')
      setMessageError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Laporan Excel gagal dibuat.')
      setMessageError(true)
    } finally {
      setSaving(false)
    }
  }

  async function saveEmployee(person: StaffProfile) {
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/employees/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: person.id,
          division: person.division ?? '',
          defaultShiftId: person.default_shift_id,
          isActive: person.is_active,
        }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      setMessage(`Data ${person.full_name ?? 'staf'} berhasil diperbarui.`)
      setMessageError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Data staf gagal diperbarui.')
      setMessageError(true)
    } finally {
      setSaving(false)
    }
  }

  async function createEmployee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    setDialogError('')
    try {
      const response = await fetch('/api/employees/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...employeeForm,
          username: employeeForm.username.trim().toLowerCase(),
          defaultShiftId: employeeForm.defaultShiftId || null,
        }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      const result = await response.json() as { employee: StaffProfile }
      if (employeeForm.role === 'staff') {
        setStaff((current) => [...current, result.employee].sort((a, b) =>
          (a.full_name ?? '').localeCompare(b.full_name ?? '', 'id-ID'),
        ))
      }
      setEmployeeModalOpen(false)
      setEmployeeForm({
        fullName: '',
        username: '',
        password: '',
        role: 'staff',
        division: '',
        defaultShiftId: '',
      })
      setMessage('Akun karyawan berhasil dibuat.')
      setMessageError(false)
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : 'Akun karyawan gagal dibuat.')
    } finally {
      setSaving(false)
    }
  }

  function openShiftForm(shift?: Shift) {
    setDialogError('')
    setShiftForm(shift
      ? {
          id: shift.id,
          name: shift.name,
          start_time: shift.start_time.slice(0, 5),
          end_time: shift.end_time.slice(0, 5),
        }
      : { id: null, name: '', start_time: '', end_time: '' })
    setShiftModalOpen(true)
  }

  async function saveShift(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    setDialogError('')
    try {
      const response = await fetch('/api/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(shiftForm),
      })
      if (!response.ok) throw new Error(await responseError(response))
      const result = await response.json() as { shift: Shift }
      setShifts((current) => {
        const updated = shiftForm.id
          ? current.map((shift) => shift.id === result.shift.id ? result.shift : shift)
          : [...current, result.shift]
        return updated.sort((a, b) => a.start_time.localeCompare(b.start_time))
      })
      setShiftModalOpen(false)
      setMessage(shiftForm.id ? 'Shift berhasil diperbarui.' : 'Shift berhasil ditambahkan.')
      setMessageError(false)
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : 'Shift gagal disimpan.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteShift(shift: Shift) {
    if (!window.confirm(`Hapus shift ${shift.name}? Shift hanya bisa dihapus jika belum digunakan.`)) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/shifts', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: shift.id }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      setShifts((current) => current.filter((item) => item.id !== shift.id))
      setMessage('Shift berhasil dihapus.')
      setMessageError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Shift gagal dihapus.')
      setMessageError(true)
    } finally {
      setSaving(false)
    }
  }

  async function resetDevice(person: StaffProfile) {
    if (!window.confirm(`Reset perangkat untuk ${person.full_name ?? 'staf ini'}?`)) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/employees/reset-device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: person.id }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      setStaff((current) => current.map((item) => item.id === person.id ? { ...item, bound_device_id: null } : item))
      setMessage('Perangkat berhasil direset.')
      setMessageError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Perangkat gagal direset.')
      setMessageError(true)
    } finally {
      setSaving(false)
    }
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/club-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      })
      if (!response.ok) throw new Error(await responseError(response))
      setMessage('Pengaturan klub berhasil disimpan.')
      setMessageError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Pengaturan gagal disimpan.')
      setMessageError(true)
    } finally {
      setSaving(false)
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setMessage('Browser ini tidak mendukung lokasi GPS.')
      setMessageError(true)
      return
    }
    setSaving(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setSettings((current) => ({ ...current, latitude: coords.latitude, longitude: coords.longitude }))
        setMessage('Koordinat lokasi berhasil diambil. Simpan pengaturan untuk menerapkan perubahan.')
        setMessageError(false)
        setSaving(false)
      },
      (error) => {
        setMessage(error.code === error.PERMISSION_DENIED
          ? 'Izin lokasi ditolak. Aktifkan akses lokasi pada browser.'
          : 'Lokasi GPS tidak dapat diperoleh. Periksa koneksi dan coba lagi.')
        setMessageError(true)
        setSaving(false)
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    )
  }

  function updateEmployee(id: string, values: Partial<StaffProfile>) {
    setStaff((current) => current.map((person) => person.id === id ? { ...person, ...values } : person))
  }

  return (
    <main className="min-h-screen bg-[#FAF9F6] text-[#111315]">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#111315]">Kalara Padel Club</p>
            <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">Dashboard Manajer — Kalara Padel Club</h1>
            <p className="mt-1 text-sm text-stone-600">Akun aktif: {userName}</p>
          </div>
          <LogoutButton compact />
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <section aria-label="Statistik absensi hari ini" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total Staf Aktif" value={stats.total} icon={<Users size={19} />} />
          <StatCard label="Hadir Tepat Waktu" value={stats.onTime} icon={<Check size={19} />} />
          <StatCard label="Terlambat" value={stats.late} icon={<Clock3 size={19} />} />
          <StatCard label="Belum Hadir" value={stats.absent} icon={<CalendarDays size={19} />} />
        </section>

        {message && (
          <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${messageError ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'}`}>
            {message}
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className="flex flex-wrap gap-1 border-b border-stone-200 p-2" role="tablist" aria-label="Bagian dashboard">
            <TabButton active={activeTab === 'attendance'} onClick={() => setActiveTab('attendance')} icon={<CalendarDays size={17} />}>Log Kehadiran</TabButton>
            <TabButton active={activeTab === 'employees'} onClick={() => setActiveTab('employees')} icon={<Users size={17} />}>Karyawan & Perangkat</TabButton>
            <TabButton active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} icon={<Settings size={17} />}>Lokasi & Shift Klub</TabButton>
          </div>

          {activeTab === 'attendance' && (
            <div className="p-4 sm:p-6">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                <div>
                  <h2 className="text-lg font-bold">Log Kehadiran</h2>
                  <p className="mt-1 text-sm text-stone-500">Tanggal laporan dan waktu dicatat dalam WITA.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:flex xl:items-end">
                  <label className={labelClass}>
                    Tanggal
                    <input type="date" value={selectedDate} max={today} onChange={(event) => void loadDate(event.target.value)} className={`${inputClass} tabular-nums`} />
                  </label>
                  <label className={labelClass}>
                    Cari nama
                    <span className="relative mt-1 block">
                      <Search size={16} className="absolute left-3 top-3.5 text-stone-400" />
                      <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nama staf" className={`${inputClass} mt-0 pl-9`} />
                    </span>
                  </label>
                  <label className={labelClass}>
                    Filter status
                    <span className="relative mt-1 block">
                      <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={`${inputClass} appearance-none pr-9`}>
                        <option value="all">Semua</option>
                        <option value="on_time">Tepat Waktu</option>
                        <option value="late">Terlambat</option>
                        <option value="absent">Belum Hadir</option>
                      </select>
                      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-3.5 text-stone-400" />
                    </span>
                  </label>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-3 rounded-lg border border-stone-200 bg-[#FAF9F6] p-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className={labelClass}>
                    Periode export
                    <select value={exportScope} onChange={(event) => setExportScope(event.target.value as 'date' | 'month')} className={inputClass}>
                      <option value="date">Tanggal terpilih</option>
                      <option value="month">Satu bulan</option>
                    </select>
                  </label>
                  {exportScope === 'month' && (
                    <label className={labelClass}>
                      Bulan
                      <input type="month" value={exportMonth} onChange={(event) => setExportMonth(event.target.value)} className={`${inputClass} tabular-nums`} />
                    </label>
                  )}
                </div>
                <button type="button" onClick={() => void exportExcel()} disabled={saving || loadingDate} className={primaryButton}>
                  <Download size={17} /> Export Excel (.xlsx)
                </button>
              </div>

              <div className="mt-4 overflow-x-auto rounded-lg border border-stone-200">
                <table className="w-full min-w-[1100px] border-collapse text-left text-sm">
                  <thead className="bg-[#FAF9F6] text-xs font-semibold uppercase tracking-wide text-stone-600">
                    <tr>
                      <th className="px-4 py-3">Nama</th><th className="px-4 py-3">Divisi</th><th className="px-4 py-3">Shift</th>
                      <th className="px-4 py-3">Jam Masuk</th><th className="px-4 py-3">Jam Pulang</th><th className="px-4 py-3">Jarak GPS</th>
                      <th className="px-4 py-3">Status</th><th className="px-4 py-3">Catatan</th><th className="px-4 py-3">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {loadingDate ? (
                      <tr><td colSpan={9} className="px-4 py-10 text-center text-stone-500">Memuat laporan...</td></tr>
                    ) : filteredStaff.map((person) => {
                      const record = attendanceByUser.get(person.id)
                      const shift = shifts.find((item) => item.id === (record?.shift_id ?? person.default_shift_id))
                      const shiftChanged = record?.shift_id !== null &&
                        record?.shift_id !== undefined &&
                        record.shift_id !== person.default_shift_id
                      return (
                        <tr key={person.id} className="align-top">
                          <td className="px-4 py-3 font-semibold">{person.full_name ?? 'Tanpa nama'}</td>
                          <td className="px-4 py-3 text-stone-600">{person.division || '—'}</td>
                          <td className="px-4 py-3 text-stone-600">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span>{shift?.name ?? 'Belum diatur'}</span>
                              {shiftChanged && (
                                <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                  Ganti Shift
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">{displayTime(record?.check_in_at ?? null)}</td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">{displayTime(record?.check_out_at ?? null)}</td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">{record?.check_in_distance_m === null || record?.check_in_distance_m === undefined ? '—' : `${record.check_in_distance_m} m`}</td>
                          <td className="min-w-[170px] whitespace-nowrap px-4 py-3">
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(record?.status ?? null)}`}>
                                {statusLabel(record?.status ?? null)}
                                {record?.status === 'late' && <span className="font-mono tabular-nums">· {record.late_minutes ?? 0} mnt</span>}
                              </span>
                              {record?.is_manual_entry && <span className="rounded bg-white px-1.5 py-0.5 text-xs font-semibold">Manual</span>}
                            </span>
                          </td>
                          <td className="max-w-56 whitespace-normal px-4 py-3 text-stone-600">{record?.notes || '—'}</td>
                          <td className="px-4 py-3">
                            <button type="button" onClick={() => openManualForm(person)} className="inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-stone-200 px-3 text-xs font-semibold text-stone-700 hover:bg-[#FAF9F6]">
                              <Pencil size={14} /> Absen / Koreksi Manual
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                    {!loadingDate && filteredStaff.length === 0 && (
                      <tr><td colSpan={9} className="px-4 py-10 text-center text-stone-500">Tidak ada staf yang cocok dengan filter.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'employees' && (
            <div className="p-4 sm:p-6">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold">Manajemen Karyawan & Device Binding</h2>
                  <p className="mt-1 text-sm text-stone-500">Atur divisi, shift kerja, status akun, dan perangkat absensi.</p>
                </div>
                <button type="button" onClick={() => {
                  setDialogError('')
                  setEmployeeModalOpen(true)
                }} className={primaryButton}>
                  <Plus size={17} /> Tambah Karyawan
                </button>
              </div>
              <div className="space-y-3">
                {staff.map((person) => (
                  <article key={person.id} className="rounded-lg border border-stone-200 p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-48">
                        <h3 className="font-semibold">{person.full_name ?? 'Tanpa nama'}</h3>
                        <p className="mt-1 text-sm text-stone-500">{person.is_active ? 'Aktif' : 'Nonaktif'} · {person.bound_device_id ? 'Perangkat terdaftar' : 'Belum terdaftar'}</p>
                      </div>
                      <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label className={labelClass}>
                          Divisi
                          <input value={person.division ?? ''} onChange={(event) => updateEmployee(person.id, { division: event.target.value })} className={inputClass} />
                        </label>
                        <label className={labelClass}>
                          Shift
                          <select value={person.default_shift_id ?? ''} onChange={(event) => updateEmployee(person.id, { default_shift_id: event.target.value || null })} className={inputClass}>
                            <option value="">Belum diatur</option>
                            {shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name} ({shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)})</option>)}
                          </select>
                        </label>
                        <label className={labelClass}>
                          Status akun
                          <select value={person.is_active ? 'active' : 'inactive'} onChange={(event) => updateEmployee(person.id, { is_active: event.target.value === 'active' })} className={inputClass}>
                            <option value="active">Aktif</option><option value="inactive">Nonaktif</option>
                          </select>
                        </label>
                        <div className="flex flex-wrap items-end gap-2">
                          <button type="button" onClick={() => void saveEmployee(person)} disabled={saving} className={primaryButton}><Save size={16} /> Simpan</button>
                          <button type="button" onClick={() => void resetDevice(person)} disabled={saving || !person.bound_device_id} className={secondaryButton}><RefreshCw size={16} /> Reset Perangkat</button>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-xs text-stone-500">
                      <Laptop size={14} />
                      Perangkat: {person.bound_device_id ? 'Terdaftar' : 'Belum Terdaftar'}
                    </div>
                  </article>
                ))}
                {staff.length === 0 && <p className="rounded-lg border border-stone-200 p-6 text-center text-sm text-stone-500">Belum ada akun staf.</p>}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="p-4 sm:p-6">
              <div className="mb-5">
                <h2 className="text-lg font-bold">Pengaturan Lokasi GPS & Shift Klub</h2>
                <p className="mt-1 text-sm text-stone-500">Perubahan lokasi dipakai untuk validasi radius absensi QR.</p>
              </div>
              <form onSubmit={saveSettings} className="max-w-3xl space-y-5">
                <label className={labelClass}>
                  Nama klub
                  <input required maxLength={120} value={settings.club_name} onChange={(event) => setSettings({ ...settings, club_name: event.target.value })} className={inputClass} />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={labelClass}>
                    Latitude
                    <input required type="number" step="any" min="-90" max="90" value={settings.latitude} onChange={(event) => setSettings({ ...settings, latitude: Number(event.target.value) })} className={`${inputClass} font-mono tabular-nums`} />
                  </label>
                  <label className={labelClass}>
                    Longitude
                    <input required type="number" step="any" min="-180" max="180" value={settings.longitude} onChange={(event) => setSettings({ ...settings, longitude: Number(event.target.value) })} className={`${inputClass} font-mono tabular-nums`} />
                  </label>
                  <label className={labelClass}>
                    Radius absensi (meter)
                    <input required type="number" min="1" step="1" value={settings.radius_meters} onChange={(event) => setSettings({ ...settings, radius_meters: Number(event.target.value) })} className={`${inputClass} font-mono tabular-nums`} />
                  </label>
                  <label className={labelClass}>
                    Interval QR (detik)
                    <input required type="number" min="1" step="1" value={settings.qr_interval_seconds} onChange={(event) => setSettings({ ...settings, qr_interval_seconds: Number(event.target.value) })} className={`${inputClass} font-mono tabular-nums`} />
                  </label>
                  <label className={labelClass}>
                    Toleransi keterlambatan (menit)
                    <input required type="number" min="0" step="1" value={settings.late_tolerance_minutes} onChange={(event) => setSettings({ ...settings, late_tolerance_minutes: Number(event.target.value) })} className={`${inputClass} font-mono tabular-nums`} />
                  </label>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={useCurrentLocation} disabled={saving} className={secondaryButton}><MapPin size={17} /> Gunakan Lokasi GPS Saat Ini</button>
                  <button type="submit" disabled={saving} className={primaryButton}><Save size={17} /> Simpan Pengaturan</button>
                </div>
              </form>

              <div className="mt-8 border-t border-stone-200 pt-6">
                <h3 className="font-semibold">Daftar shift klub</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {shifts.map((shift) => (
                    <div key={shift.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{shift.name}</p>
                        <p className="mt-1 font-mono text-stone-600 tabular-nums">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button type="button" onClick={() => openShiftForm(shift)} disabled={saving} aria-label={`Edit shift ${shift.name}`} className="grid h-9 w-9 place-items-center rounded-lg border border-stone-200 text-stone-600 hover:bg-[#FAF9F6] disabled:opacity-60">
                          <Pencil size={15} />
                        </button>
                        <button type="button" onClick={() => void deleteShift(shift)} disabled={saving} aria-label={`Hapus shift ${shift.name}`} className="grid h-9 w-9 place-items-center rounded-lg border border-stone-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {shifts.length === 0 && <p className="text-sm text-stone-500">Belum ada shift yang dikonfigurasi.</p>}
                </div>
                <button type="button" onClick={() => openShiftForm()} className={`${primaryButton} mt-4`}>
                  <Plus size={17} /> Tambah Shift
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {editingAttendance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#111315]/50 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setEditingAttendance(null)
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="manual-title" className="my-auto w-full max-w-lg rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#111315]">Absensi Manual · {selectedDate}</p>
                <h2 id="manual-title" className="mt-1 text-lg font-bold"> {editingAttendance.full_name ?? 'Staf'}</h2>
              </div>
              <button type="button" onClick={() => setEditingAttendance(null)} disabled={saving} aria-label="Tutup modal" className="grid h-9 w-9 place-items-center rounded-lg border border-stone-200 text-stone-600 hover:bg-[#FAF9F6]"><X size={18} /></button>
            </div>
            <form onSubmit={saveManualAttendance} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Jam masuk (WITA)<input type="time" value={manualForm.checkInTime} onChange={(event) => setManualForm({ ...manualForm, checkInTime: event.target.value })} className={`${inputClass} font-mono tabular-nums`} /></label>
                <label className={labelClass}>Jam pulang (WITA)<input type="time" value={manualForm.checkOutTime} onChange={(event) => setManualForm({ ...manualForm, checkOutTime: event.target.value })} className={`${inputClass} font-mono tabular-nums`} /></label>
              </div>
              <label className={labelClass}>
                Status
                <select value={manualForm.status} onChange={(event) => setManualForm({ ...manualForm, status: event.target.value as AttendanceStatus })} className={inputClass}>
                  <option value="on_time">Tepat waktu</option><option value="late">Terlambat</option><option value="excused">Izin</option><option value="absent">Belum hadir</option>
                </select>
              </label>
              <label className={labelClass}>
                Catatan alasan <span className="text-red-600">*</span>
                <textarea required maxLength={1000} value={manualForm.notes} onChange={(event) => setManualForm({ ...manualForm, notes: event.target.value })} rows={3} placeholder="Contoh: HP mati, lupa check-out, izin" className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#111315] focus:ring-2 focus:ring-stone-200" />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditingAttendance(null)} disabled={saving} className={secondaryButton}>Batal</button>
                <button type="submit" disabled={saving} className={primaryButton}><Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Absensi'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {employeeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#111315]/50 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setEmployeeModalOpen(false)
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="employee-create-title" className="my-auto w-full max-w-lg rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="employee-create-title" className="text-lg font-bold">Tambah Karyawan</h2>
                <p className="mt-1 text-sm text-stone-500">Buat akun dengan username untuk akses sistem.</p>
              </div>
              <button type="button" onClick={() => setEmployeeModalOpen(false)} disabled={saving} aria-label="Tutup modal" className="grid h-9 w-9 place-items-center rounded-lg border border-stone-200 text-stone-600 hover:bg-[#FAF9F6]"><X size={18} /></button>
            </div>
            {dialogError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{dialogError}</p>}
            <form onSubmit={createEmployee} className="mt-5 space-y-4">
              <label className={labelClass}>Nama Lengkap<input required maxLength={120} value={employeeForm.fullName} onChange={(event) => setEmployeeForm({ ...employeeForm, fullName: event.target.value })} className={inputClass} /></label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Username<input required maxLength={50} pattern="[A-Za-z0-9._-]+" autoComplete="off" value={employeeForm.username} onChange={(event) => setEmployeeForm({ ...employeeForm, username: event.target.value.toLowerCase() })} className={inputClass} placeholder="andi" /></label>
                <label className={labelClass}>Password Awal<input required minLength={6} autoComplete="new-password" type="password" value={employeeForm.password} onChange={(event) => setEmployeeForm({ ...employeeForm, password: event.target.value })} className={inputClass} /></label>
                <label className={labelClass}>
                  Role
                  <select value={employeeForm.role} onChange={(event) => setEmployeeForm({ ...employeeForm, role: event.target.value as 'staff' | 'admin' | 'kiosk' })} className={inputClass}>
                    <option value="staff">Staff</option><option value="admin">Admin</option><option value="kiosk">Kiosk</option>
                  </select>
                </label>
                <label className={labelClass}>Divisi<input maxLength={100} value={employeeForm.division} onChange={(event) => setEmployeeForm({ ...employeeForm, division: event.target.value })} className={inputClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>
                  Shift Default
                  <select value={employeeForm.defaultShiftId} onChange={(event) => setEmployeeForm({ ...employeeForm, defaultShiftId: event.target.value })} className={inputClass}>
                    <option value="">Belum diatur</option>
                    {shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name} ({shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)})</option>)}
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEmployeeModalOpen(false)} disabled={saving} className={secondaryButton}>Batal</button>
                <button type="submit" disabled={saving} className={primaryButton}><Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Karyawan'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {shiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#111315]/50 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setShiftModalOpen(false)
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="shift-form-title" className="my-auto w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="shift-form-title" className="text-lg font-bold">{shiftForm.id ? 'Edit Shift' : 'Tambah Shift'}</h2>
                <p className="mt-1 text-sm text-stone-500">Atur nama dan rentang waktu shift dalam waktu lokal klub.</p>
              </div>
              <button type="button" onClick={() => setShiftModalOpen(false)} disabled={saving} aria-label="Tutup modal" className="grid h-9 w-9 place-items-center rounded-lg border border-stone-200 text-stone-600 hover:bg-[#FAF9F6]"><X size={18} /></button>
            </div>
            {dialogError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{dialogError}</p>}
            <form onSubmit={saveShift} className="mt-5 space-y-4">
              <label className={labelClass}>Nama Shift<input required maxLength={100} value={shiftForm.name} onChange={(event) => setShiftForm({ ...shiftForm, name: event.target.value })} className={inputClass} /></label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Jam Mulai<input required type="time" value={shiftForm.start_time} onChange={(event) => setShiftForm({ ...shiftForm, start_time: event.target.value })} className={`${inputClass} font-mono tabular-nums`} /></label>
                <label className={labelClass}>Jam Selesai<input required type="time" value={shiftForm.end_time} onChange={(event) => setShiftForm({ ...shiftForm, end_time: event.target.value })} className={`${inputClass} font-mono tabular-nums`} /></label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShiftModalOpen(false)} disabled={saving} className={secondaryButton}>Batal</button>
                <button type="submit" disabled={saving} className={primaryButton}><Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Shift'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <article className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 text-stone-500">
        <span className="text-xs font-semibold sm:text-sm">{label}</span>
        {icon}
      </div>
      <p className="mt-3 font-mono text-2xl font-bold text-[#111315] tabular-nums sm:text-3xl">{value}</p>
    </article>
  )
}

function TabButton({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${active ? 'bg-[#111315] text-white' : 'text-stone-600 hover:bg-[#FAF9F6] hover:text-[#111315]'}`}
    >
      {icon}{children}
    </button>
  )
}
