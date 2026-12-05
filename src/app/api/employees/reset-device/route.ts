import { NextResponse } from 'next/server'
import { getManagerContext } from '@/src/lib/supabase/manager'

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || typeof (body as Record<string, unknown>).userId !== 'string') {
    return NextResponse.json({ error: 'ID staf wajib diisi.' }, { status: 400 })
  }

  const context = await getManagerContext()
  if (!context.ok) return context.error
  const { supabase } = context
  const userId = (body as { userId: string }).userId

  const { data, error } = await supabase
    .from('profiles')
    .update({ bound_device_id: null })
    .eq('id', userId)
    .eq('role', 'staff')
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('Gagal mereset perangkat staf:', error)
    return NextResponse.json({ error: 'Perangkat staf tidak dapat direset.' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Akun staf tidak ditemukan.' }, { status: 404 })

  return NextResponse.json({ message: 'Perangkat berhasil direset.' })
}
