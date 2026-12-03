import { NextResponse } from 'next/server'
import { generateQrToken } from '@/src/lib/totp'

export async function GET() {
  const serverTime = Date.now()
  const qr = generateQrToken(serverTime)

  return NextResponse.json({
    token: qr.token,
    remainingSeconds: qr.remainingSeconds,
    intervalSeconds: qr.intervalSeconds,
    serverTime,
  }, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}
