const DEVICE_ID_KEY = 'kalara_device_id'
const DEVICE_ID_COOKIE = 'kalara_device_id'

function createDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  return `kalara-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function readCookie() {
  const cookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${DEVICE_ID_COOKIE}=`))

  return cookie?.slice(DEVICE_ID_COOKIE.length + 1) || null
}

function writeCookie(deviceId: string) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${DEVICE_ID_COOKIE}=${deviceId}; Path=/; Max-Age=315360000; SameSite=Lax${secure}`
}

export function getOrCreateDeviceId() {
  if (typeof window === 'undefined') {
    throw new Error('ID perangkat hanya dapat dibuat di browser.')
  }

  let deviceId: string | null = null
  try {
    deviceId = window.localStorage.getItem(DEVICE_ID_KEY)
  } catch {
    deviceId = readCookie()
  }

  if (!deviceId) deviceId = readCookie()
  if (!deviceId) deviceId = createDeviceId()

  try {
    window.localStorage.setItem(DEVICE_ID_KEY, deviceId)
  } catch {
    writeCookie(deviceId)
    return deviceId
  }

  writeCookie(deviceId)
  return deviceId
}
