'use client'

import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { createClient } from '@/src/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { LogOut, Radio, RefreshCw } from 'lucide-react'

type QrPayload = { token: string; remainingSeconds: number; intervalSeconds: number }

export default function KioskPage() {
  const router = useRouter()
  const supabase = createClient()
  const [clubName, setClubName] = useState('Kalara Padel Club')
  const [now, setNow] = useState<Date | null>(null)
  const [qr, setQr] = useState<QrPayload>({ token: 'Memuat...', remainingSeconds: 15, intervalSeconds: 15 })
  const [online, setOnline] = useState(true)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    const originFrame = window.requestAnimationFrame(() => setOrigin(window.location.origin))
    return () => window.cancelAnimationFrame(originFrame)
  }, [])

  useEffect(() => {
    setNow(new Date())
    const clock = window.setInterval(() => setNow(new Date()), 1000)
    supabase.from('club_settings').select('club_name').limit(1).maybeSingle().then(({ data }) => {
      if (data?.club_name) setClubName(data.club_name)
    })

    let stop = false
    async function syncQr() {
      try {
        const response = await fetch('/api/qr/current', { cache: 'no-store' })
        if (!response.ok) throw new Error('Gagal sinkronisasi')
        const data = await response.json() as QrPayload
        if (!stop) setQr(data)
        setOnline(true)
      } catch {
        setOnline(false)
      }
    }

    syncQr()
    const sync = window.setInterval(syncQr, 5000)
    const countdown = window.setInterval(() => {
      setQr((current) => ({ ...current, remainingSeconds: current.remainingSeconds > 1 ? current.remainingSeconds - 1 : 15 }))
    }, 1000)

    return () => {
      stop = true
      window.clearInterval(clock)
      window.clearInterval(sync)
      window.clearInterval(countdown)
    }
  }, [])

  async function logout() {
    await supabase.auth.signOut()
    router.replace('/login')
    router.refresh()
  }

  const witaTime = now
    ? new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      }).format(now)
    : '--:--:--'
  const witaDate = now
    ? new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      }).format(now)
    : 'Memuat tanggal...'
  const progress = Math.max(0, Math.min(100, (qr.remainingSeconds / qr.intervalSeconds) * 100))

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#0F172A] text-white">
      <header className="relative z-10 flex items-center justify-between px-6 py-5 md:px-10">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-emerald-400">Absensi Digital</p>
          <h1 className="mt-1 text-xl font-bold md:text-2xl">{clubName}</h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs md:text-sm">
            {online ? <Radio size={16} className="text-emerald-400" /> : <RefreshCw size={16} className="animate-spin text-amber-400" />}
            <span>{online ? 'Online · Sinkronisasi Server' : 'Mencoba sinkronisasi...'}</span>
          </div>
          <button onClick={logout} className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/5 hover:bg-white/10" aria-label="Logout"><LogOut size={17} /></button>
        </div>
      </header>

      <section className="relative z-10 mx-auto flex min-h-[calc(100vh-92px)] max-w-6xl items-center justify-center px-5 pb-28">
        <div className="w-full text-center">
          <div className="mb-5">
            <time className="font-mono text-4xl font-bold tracking-wider text-white tabular-nums md:text-6xl">{witaTime}</time>
            <p className="mt-2 text-sm text-slate-300 md:text-base">{witaDate} · WITA</p>
          </div>

          <div className="mx-auto rounded-xl border border-white/10 bg-white p-5 md:w-[420px] md:p-7">
            <QRCodeSVG value={qr.token} size={330} level="H" marginSize={1} className="mx-auto h-auto max-h-[42vh] w-full max-w-[330px]" />
            <p className="mt-3 break-all font-mono text-2xl font-black tracking-[0.12em] text-[#0F172A] tabular-nums select-all">{qr.token}</p>
            <p className="mt-1 text-xs tabular-nums text-slate-500">Kode diperbarui dalam {qr.remainingSeconds} detik</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-[#059669] transition-all duration-1000" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      </section>

      {origin && (
        <aside className="absolute bottom-5 right-5 z-20 flex items-center gap-3 rounded-xl border border-white/10 bg-[#172033] p-3">
          <QRCodeSVG value={origin} size={68} level="M" bgColor="#ffffff" fgColor="#0f172a" />
          <p className="max-w-44 text-xs leading-relaxed text-slate-200">Tambah web ke Home Screen</p>
        </aside>
      )}
    </main>
  )
}
