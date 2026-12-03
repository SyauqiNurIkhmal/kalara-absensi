import { createHmac, timingSafeEqual } from 'node:crypto'

export const QR_INTERVAL_SECONDS = 15

function secret() {
  return process.env.QR_SECRET_KEY || 'rahasia_kalara_padel_2026_aman'
}

function cycleAt(timeMs: number) {
  return Math.floor(timeMs / 1000 / QR_INTERVAL_SECONDS)
}

function generateForCycle(cycle: number) {
  const digest = createHmac('sha256', secret())
    .update(`kalara-qr:${cycle}`)
    .digest('hex')
  const code = parseInt(digest.slice(-8), 16) % 1000000
  return `KLR-${code.toString().padStart(6, '0')}`
}

export function generateQrToken(nowMs: number = Date.now()) {
  return {
    token: generateForCycle(cycleAt(nowMs)),
    remainingSeconds: QR_INTERVAL_SECONDS - (Math.floor(nowMs / 1000) % QR_INTERVAL_SECONDS),
    intervalSeconds: QR_INTERVAL_SECONDS,
  }
}

export function verifyQrToken(token: string) {
  if (!/^KLR-\d{6}$/.test(token)) return false
  const nowCycle = cycleAt(Date.now())
  const candidates = [nowCycle, nowCycle - 1]
  return candidates.some((cycle) => {
    const expected = Buffer.from(generateForCycle(cycle))
    const supplied = Buffer.from(token)
    return expected.length === supplied.length && timingSafeEqual(expected, supplied)
  })
}
