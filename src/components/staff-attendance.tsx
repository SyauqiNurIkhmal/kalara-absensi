'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Html5Qrcode } from 'html5-qrcode'
import { useRouter } from 'next/navigation'
import {
  CalendarDays,
  Camera,
  Check,
  Clock3,
  LockKeyhole,
  MapPin,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react'
import LogoutButton from '@/src/components/logout-button'
import { getOrCreateDeviceId } from '@/src/lib/device-fingerprint'
import { createClient } from '@/src/lib/supabase/client'

type AttendanceStatus = 'on_time' | 'late' | 'excused' | 'absent'

type AttendanceRecord = {
  id: string
  shift_id?: string | null
  attendance_date: string
  check_in_at: string | null
  check_out_at: string | null
  status: AttendanceStatus | string
  late_minutes: number | null
  check_in_distance_m: number | null
}

type StaffProfile = {
  fullName: string
  division: string | null
  boundDeviceId: string | null
  defaultShiftId: string | null
}

type Shift = {
  id: string
  name: string
  start_time: string
  end_time: string
}

type Coordinates = { latitude: number; longitude: number }
type LocationResult = { coordinates: Coordinates } | { error: string }

function formatTime(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value))
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00+08:00`))
}

function formatShiftTime(value: string) {
  return value.slice(0, 5)
}

function statusLabel(status: string) {
  if (status === 'on_time') return 'Tepat Waktu'
  if (status === 'late') return 'Terlambat'
  if (status === 'excused') return 'Izin'
  return 'Tidak Hadir'
}

function statusClass(status: string) {
  if (status === 'on_time') return 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'
  if (status === 'late') return 'border-amber-200 bg-amber-50 text-amber-900'
  if (status === 'excused') return 'border-stone-200 bg-stone-100 text-stone-700'
  return 'border-stone-200 bg-stone-100 text-stone-600'
}

function getLocationError(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) return 'Izin lokasi ditolak. Aktifkan akses lokasi untuk melanjutkan.'
  if (error.code === error.POSITION_UNAVAILABLE) return 'Lokasi tidak tersedia. Periksa GPS perangkat Anda.'
  if (error.code === error.TIMEOUT) return 'Pencarian lokasi terlalu lama. Coba aktifkan GPS dan ulangi.'
  return 'Lokasi tidak dapat diambil. Silakan coba lagi.'
}

export default function StaffAttendance({
  today,
  profile,
  shifts,
  todayAttendance,
  history,
}: {
  today: string
  profile: StaffProfile
  shifts: Shift[]
  todayAttendance: AttendanceRecord | null
  history: AttendanceRecord[]
}) {
  const router = useRouter()
  const [selectedShiftId, setSelectedShiftId] = useState(() => {
    const preferredShiftId = todayAttendance?.shift_id ?? profile.defaultShiftId
    return preferredShiftId && shifts.some((shift) => shift.id === preferredShiftId)
      ? preferredShiftId
      : ''
  })
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [manualToken, setManualToken] = useState('')
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'searching' | 'locked' | 'error'>('idle')
  const [gpsError, setGpsError] = useState<string | null>(null)
  const [scannerError, setScannerError] = useState<string | null>(null)
  const [scanResult, setScanResult] = useState<{ success: boolean; message: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordMessageError, setPasswordMessageError] = useState(false)
  const locationPromiseRef = useRef<Promise<LocationResult> | null>(null)
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const hasScannedRef = useRef(false)
  const decodedHandlerRef = useRef<(token: string) => void>(() => {})

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setDeviceId(getOrCreateDeviceId())
      } catch {
        setScanResult({ success: false, message: 'ID perangkat tidak dapat disimpan di browser ini.' })
      }
    }, 0)

    return () => window.clearTimeout(timer)
  }, [])

  const requestLocation = useCallback((): Promise<LocationResult> => {
    setGpsStatus('searching')
    setGpsError(null)

    return new Promise<LocationResult>((resolve) => {
      if (!navigator.geolocation) {
        const error = 'Perangkat ini tidak mendukung layanan lokasi.'
        setGpsStatus('error')
        setGpsError(error)
        resolve({ error })
        return
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const coordinates = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }
          setGpsStatus('locked')
          resolve({ coordinates })
        },
        (error) => {
          const message = getLocationError(error)
          setGpsStatus('error')
          setGpsError(message)
          resolve({ error: message })
        },
        { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
      )
    })
  }, [])

  const handleToken = useCallback(async (token: string, locationPromise: Promise<LocationResult> | null) => {
    if (hasScannedRef.current) return
    hasScannedRef.current = true
    setSubmitting(true)
    setScannerError(null)

    try {
      await scannerRef.current?.stop()
    } catch {
      setScannerError('Kamera tidak dapat dihentikan. Tutup pemindai setelah absensi selesai.')
    }

    const location = await locationPromise
    if (!location || 'error' in location) {
      setGpsStatus('error')
      setGpsError(location && 'error' in location ? location.error : 'Lokasi GPS belum tersedia.')
      setSubmitting(false)
      return
    }
    if (!deviceId) {
      setScanResult({ success: false, message: 'ID perangkat belum siap. Muat ulang halaman lalu coba lagi.' })
      setSubmitting(false)
      return
    }

    try {
      const response = await fetch('/api/attendance/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          latitude: location.coordinates.latitude,
          longitude: location.coordinates.longitude,
          deviceId,
          ...(selectedShiftId ? { selectedShiftId } : {}),
        }),
      })
      const result = await response.json() as { message?: string; error?: string }
      if (!response.ok) {
        setScanResult({ success: false, message: result.error ?? 'Absensi tidak dapat diproses.' })
        return
      }

      setScanResult({ success: true, message: result.message ?? 'Absensi berhasil dicatat.' })
      router.refresh()
    } catch {
      setScanResult({ success: false, message: 'Koneksi terputus. Periksa internet lalu coba scan kembali.' })
    } finally {
      setSubmitting(false)
    }
  }, [deviceId, router, selectedShiftId])

  const handleDecoded = useCallback((token: string) => {
    void handleToken(token, locationPromiseRef.current)
  }, [handleToken])

  useEffect(() => {
    decodedHandlerRef.current = handleDecoded
  }, [handleDecoded])

  useEffect(() => {
    if (!scanOpen) return

    let cancelled = false
    let scanner: Html5Qrcode | null = null
    let started = false

    void import('html5-qrcode').then(async ({ Html5Qrcode }) => {
      if (cancelled) return

      scanner = new Html5Qrcode('staff-qr-reader')
      scannerRef.current = scanner
      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => decodedHandlerRef.current(decodedText),
          () => {},
        )
        started = true
        if (cancelled) {
          await scanner.stop()
          scanner.clear()
        }
      } catch {
        if (!cancelled) setScannerError('Kamera tidak dapat dibuka. Izinkan akses kamera dan coba lagi.')
      }
    }).catch(() => {
      if (!cancelled) setScannerError('Modul kamera gagal dimuat. Muat ulang halaman dan coba lagi.')
    })

    return () => {
      cancelled = true
      const activeScanner = scanner
      scannerRef.current = null
      if (activeScanner) {
        void (async () => {
          try {
            if (started) await activeScanner.stop()
          } catch {
            return
          } finally {
            activeScanner.clear()
          }
        })()
      }
    }
  }, [scanOpen])

  function openScanner() {
    if (!deviceId) {
      setScanResult({ success: false, message: 'ID perangkat belum siap. Muat ulang halaman lalu coba lagi.' })
      return
    }

    hasScannedRef.current = false
    setGpsError(null)
    setScannerError(null)
    setScanResult(null)
    setScanOpen(true)
    locationPromiseRef.current = requestLocation()
  }

  function submitManualToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const token = manualToken.trim()
    if (!token || submitting) return

    setScanResult(null)
    hasScannedRef.current = false
    void handleToken(token, requestLocation())
  }

  function closeScanner() {
    setScanOpen(false)
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordSaving(true)
    setPasswordMessage('')
    try {
      const supabase = createClient()
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) {
        setPasswordMessage(`Password gagal diubah: ${error.message}`)
        setPasswordMessageError(true)
      } else {
        setPasswordMessage('Password berhasil diubah.')
        setPasswordMessageError(false)
        setNewPassword('')
      }
    } catch (error) {
      setPasswordMessage(error instanceof Error ? `Password gagal diubah: ${error.message}` : 'Password gagal diubah. Silakan coba lagi.')
      setPasswordMessageError(true)
    } finally {
      setPasswordSaving(false)
    }
  }

  const isComplete = Boolean(todayAttendance?.check_in_at && todayAttendance.check_out_at)
  const checkedIn = Boolean(todayAttendance?.check_in_at)
  const selectedShift = shifts.find((item) => item.id === selectedShiftId) ?? null
  const deviceStatus = profile.boundDeviceId
    ? deviceId === profile.boundDeviceId
      ? 'Terdaftar di perangkat ini'
      : 'Terdaftar di perangkat lain'
    : 'Belum terdaftar'

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-5 text-[#111315] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-md">
        <header className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#111315]">Kalara Padel Club</p>
            <h1 className="mt-1 truncate text-xl font-bold">Halo, {profile.fullName}</h1>
            <p className="mt-1 text-sm text-stone-600">{profile.division || 'Karyawan'}</p>
            <p className="mt-2 text-sm text-stone-600">
              {selectedShift
                ? `${selectedShift.name} · ${formatShiftTime(selectedShift.start_time)}–${formatShiftTime(selectedShift.end_time)}`
                : 'Shift belum diatur'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => {
              setPasswordMessage('')
              setPasswordModalOpen(true)
            }} className="min-h-10 rounded-lg border border-stone-200 px-3 text-xs font-semibold text-stone-700 hover:bg-[#FAF9F6]">
              Ganti Password
            </button>
            <LogoutButton compact />
          </div>
        </header>

        <div className="mb-5 flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs text-stone-600">
          <ShieldCheck size={17} className={deviceStatus === 'Terdaftar di perangkat lain' ? 'text-amber-700' : 'text-emerald-900'} />
          <span>
            Perangkat: <strong className="font-semibold text-[#111315]">{deviceStatus}</strong>
            {profile.boundDeviceId && deviceId === profile.boundDeviceId && (
              <span className="ml-1 font-mono tabular-nums text-stone-500">{profile.boundDeviceId.slice(0, 8)}…</span>
            )}
          </span>
        </div>

        <aside className="mb-5 rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-bold text-[#111315]">Pasang di Layar Utama HP</h2>
          <p className="mt-2 text-sm text-stone-600"><span className="font-semibold text-[#111315]">Chrome Android:</span> Titik Tiga → Tambahkan ke Layar Utama.</p>
          <p className="mt-1 text-sm text-stone-600"><span className="font-semibold text-[#111315]">Safari iOS:</span> Share → Add to Home Screen.</p>
        </aside>

        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-600">
            <CalendarDays size={17} className="text-[#111315]" />
            <span>{formatDate(today)}</span>
            <span className="ml-auto text-xs font-medium text-stone-400">WITA</span>
          </div>

          <div className="mt-5">
            {isComplete ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wide text-[#111315]">Selesai Bekerja</p>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <TimeCard label="Check-In" value={formatTime(todayAttendance?.check_in_at ?? null)} />
                  <TimeCard label="Check-Out" value={formatTime(todayAttendance?.check_out_at ?? null)} />
                </div>
              </>
            ) : checkedIn ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wide text-stone-500">Sudah Check-In</p>
                <p className="mt-2 text-3xl font-bold tabular-nums">{formatTime(todayAttendance?.check_in_at ?? null)}</p>
                <span className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  todayAttendance?.status === 'late'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'
                }`}>
                  {todayAttendance?.status === 'late'
                    ? `Terlambat ${todayAttendance.late_minutes ?? 0} menit`
                    : 'Tepat Waktu'}
                </span>
              </>
            ) : (
              <>
                <p className="text-xs font-bold uppercase tracking-wide text-stone-500">Belum Check-In</p>
                <p className="mt-2 text-lg font-semibold">Absensi hari ini belum tercatat</p>
                <p className="mt-1 text-sm text-stone-500">Scan QR di area klub untuk memulai shift.</p>
              </>
            )}
          </div>
        </section>

        {shifts.length > 0 && (
          <fieldset className="mt-4">
            <legend className="mb-2 text-sm font-semibold text-stone-700">Pilih shift hari ini</legend>
            <div className="flex overflow-hidden rounded-xl border border-stone-200 bg-white">
              {shifts.map((item) => {
                const isSelected = selectedShiftId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedShiftId(item.id)}
                    disabled={checkedIn || submitting}
                    aria-pressed={isSelected}
                    className={`min-h-12 flex-1 border-r border-stone-200 px-2 py-2 text-sm font-semibold last:border-r-0 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-[#111315] text-white'
                        : 'text-stone-700 hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <span className="block truncate">{item.name}</span>
                    <span className={`mt-0.5 block font-mono text-xs tabular-nums ${isSelected ? 'text-stone-200' : 'text-stone-500'}`}>
                      {formatShiftTime(item.start_time)}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}

        <button
          type="button"
          onClick={openScanner}
          disabled={isComplete || !deviceId || deviceStatus === 'Terdaftar di perangkat lain'}
          className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#111315] px-5 py-3 font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          <ScanLine size={20} />
          {isComplete ? 'Absensi Hari Ini Lengkap' : 'Scan QR Absensi'}
        </button>

        <form onSubmit={submitManualToken} className="mt-4 rounded-xl border border-stone-200 bg-white p-4">
          <label htmlFor="manual-qr-token" className="text-sm font-semibold text-stone-700">
            Input Kode QR Manual
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="manual-qr-token"
              type="text"
              value={manualToken}
              onChange={(event) => setManualToken(event.target.value)}
              autoComplete="off"
              required
              disabled={isComplete || !deviceId || deviceStatus === 'Terdaftar di perangkat lain' || submitting}
              className="min-w-0 flex-1 rounded-lg border border-stone-200 px-3 py-2 text-sm font-mono tabular-nums outline-none focus:border-[#111315] focus:ring-2 focus:ring-stone-200 disabled:bg-stone-100"
              aria-label="Kode QR absensi"
            />
            <button
              type="submit"
              disabled={!manualToken.trim() || isComplete || !deviceId || deviceStatus === 'Terdaftar di perangkat lain' || submitting}
              className="min-h-12 rounded-lg bg-[#111315] px-4 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              {submitting ? 'Mengirim...' : 'Kirim'}
            </button>
          </div>
          {!scanOpen && gpsError && (
            <p className="mt-2 text-sm text-rose-700" role="alert">{gpsError}</p>
          )}
        </form>

        {scanResult && !scanOpen && (
          <div className={`mt-4 flex items-start gap-3 rounded-xl border p-4 text-sm ${
            scanResult.success
              ? 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`} role="status">
            {scanResult.success ? <Check size={18} className="mt-0.5 shrink-0" /> : <X size={18} className="mt-0.5 shrink-0" />}
            <p>{scanResult.message}</p>
          </div>
        )}

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold">Riwayat Kehadiran</h2>
            <span className="text-xs text-stone-500">Bulan ini · WITA</span>
          </div>
          {history.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white px-4 py-7 text-center text-sm text-stone-500">
              Belum ada riwayat absensi bulan ini.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((record) => (
                <article key={record.id} className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{formatDate(record.attendance_date)}</p>
                    <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${statusClass(record.status)}`}>
                      {statusLabel(record.status)}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <HistoryValue label="Masuk" value={formatTime(record.check_in_at)} />
                    <HistoryValue label="Pulang" value={formatTime(record.check_out_at)} />
                    <HistoryValue
                      label="Jarak GPS"
                      value={record.check_in_distance_m === null
                        ? '—'
                        : `${record.check_in_distance_m.toFixed(1)} m`}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {scanOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#111315]/70 p-0 sm:items-center sm:p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="scanner-title"
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 id="scanner-title" className="font-bold">Scan QR Absensi</h2>
                <p className="mt-1 text-xs text-stone-500">Arahkan kamera ke QR pada layar kasir.</p>
              </div>
              <button
                type="button"
                onClick={closeScanner}
                className="grid min-h-12 min-w-12 place-items-center rounded-lg border border-stone-200 text-stone-600"
                aria-label="Tutup pemindai"
              >
                <X size={19} />
              </button>
            </div>

            <div className={`mt-4 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
              gpsStatus === 'locked'
                ? 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'
                : 'border-stone-200'
            }`}>
              <MapPin size={17} className={gpsStatus === 'locked' ? 'text-emerald-900' : 'text-stone-500'} />
              <span>
                {gpsStatus === 'searching' && 'Mencari lokasi...'}
                {gpsStatus === 'locked' && 'Lokasi terkunci'}
                {gpsStatus === 'error' && 'Lokasi tidak tersedia'}
                {gpsStatus === 'idle' && 'Menyiapkan GPS...'}
              </span>
              {gpsStatus === 'locked' && <Check size={16} className="ml-auto text-emerald-900" />}
            </div>
            {gpsError && <p className="mt-2 text-sm text-rose-700" role="alert">{gpsError}</p>}

            {!scanResult && (
              <div className="relative mt-4 overflow-hidden rounded-xl bg-[#111315]">
                <div id="staff-qr-reader" className="min-h-64 w-full" />
                {!scannerError && !submitting && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center">
                    <div className="h-48 w-48 rounded-2xl border-2 border-[#FAF9F6]/90" />
                  </div>
                )}
              </div>
            )}
            {scannerError && <p className="mt-3 text-sm text-rose-700" role="alert">{scannerError}</p>}

            {submitting && (
              <p className="mt-4 flex items-center justify-center gap-2 text-sm font-medium text-stone-600">
                <Camera size={17} /> Memverifikasi absensi...
              </p>
            )}
            {scanResult && (
              <div className={`mt-4 rounded-xl border p-4 text-sm ${
                scanResult.success
                  ? 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`} role="status">
                <p className="font-semibold">{scanResult.success ? 'Absensi berhasil' : 'Absensi belum berhasil'}</p>
                <p className="mt-1">{scanResult.message}</p>
              </div>
            )}
            {gpsStatus === 'error' && !scanResult && (
              <button
                type="button"
                onClick={() => {
                  closeScanner()
                  window.setTimeout(openScanner, 0)
                }}
                className="mt-4 min-h-12 w-full rounded-xl border border-stone-200 font-semibold text-stone-700"
              >
                Coba lagi
              </button>
            )}
            {(scanResult || scannerError) && (
              <button
                type="button"
                onClick={closeScanner}
                className="mt-4 min-h-12 w-full rounded-xl bg-[#111315] font-semibold text-white"
              >
                Tutup
              </button>
            )}
          </section>
        </div>
      )}
      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111315]/50 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !passwordSaving) setPasswordModalOpen(false)
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="password-title" className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="password-title" className="text-lg font-bold">Ganti Password</h2>
                <p className="mt-1 text-sm text-stone-500">Masukkan password baru minimal 6 karakter.</p>
              </div>
              <button type="button" onClick={() => setPasswordModalOpen(false)} disabled={passwordSaving} aria-label="Tutup modal" className="grid h-9 w-9 place-items-center rounded-lg border border-stone-200 text-stone-600 hover:bg-[#FAF9F6]"><X size={18} /></button>
            </div>
            <form onSubmit={changePassword} className="mt-5 space-y-4">
              <label className="block text-sm font-medium text-stone-700">
                Password baru
                <span className="mt-1 flex items-center rounded-lg border border-stone-200 px-3 focus-within:border-[#111315] focus-within:ring-2 focus-within:ring-stone-200">
                  <LockKeyhole size={17} className="shrink-0 text-stone-400" />
                  <input required minLength={6} autoComplete="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="h-11 w-full bg-transparent px-3 text-sm outline-none" />
                </span>
              </label>
              {passwordMessage && (
                <p role={passwordMessageError ? 'alert' : 'status'} className={`rounded-lg border px-3 py-2 text-sm ${passwordMessageError ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-900/20 bg-emerald-950/10 text-emerald-900'}`}>
                  {passwordMessage}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPasswordModalOpen(false)} disabled={passwordSaving} className="min-h-11 rounded-lg border border-stone-200 px-4 text-sm font-semibold text-stone-700 hover:bg-[#FAF9F6]">Tutup</button>
                <button type="submit" disabled={passwordSaving} className="min-h-11 rounded-lg bg-[#111315] px-4 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60">
                  {passwordSaving ? 'Menyimpan...' : 'Simpan Password'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

function TimeCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-3">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
    </div>
  )
}

function HistoryValue({ label, value }: { label: string; value: string }) {
  const Icon = label === 'Masuk' ? Clock3 : label === 'Pulang' ? Check : MapPin

  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1 text-stone-500">
        <Icon size={12} /> {label}
      </p>
      <p className="mt-1 truncate font-semibold tabular-nums text-[#111315]">{value}</p>
    </div>
  )
}
