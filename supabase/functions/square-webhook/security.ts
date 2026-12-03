export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const bufA = enc.encode(a)
  const bufB = enc.encode(b)
  if (bufA.length !== bufB.length) {
    return false
  }
  let diff = 0
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i]
  }
  return diff === 0
}

export async function computeSquareSignature(
  signatureKey: string,
  notificationUrl: string,
  rawBody: string
): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(signatureKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const payload = enc.encode(notificationUrl + rawBody)
  const sigBuffer = await crypto.subtle.sign('HMAC', key, payload)
  const bytes = new Uint8Array(sigBuffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export async function verifySquareSignature(params: {
  signatureHeader: string | null
  signatureKey: string | undefined
  notificationUrl: string
  rawBody: string
}): Promise<boolean> {
  const { signatureHeader, signatureKey, notificationUrl, rawBody } = params
  if (!signatureHeader || !signatureKey || !notificationUrl) {
    return false
  }
  const expected = await computeSquareSignature(signatureKey, notificationUrl, rawBody)
  return timingSafeEqual(signatureHeader.trim(), expected)
}

export function isEventTimestampValid(
  eventCreatedAt: string | undefined,
  nowMs = Date.now(),
  maxAgeMs = 5 * 60 * 1000,
  maxFutureSkewMs = 60 * 1000
): boolean {
  if (!eventCreatedAt) return false
  const parsed = Date.parse(eventCreatedAt)
  if (Number.isNaN(parsed)) return false
  const age = nowMs - parsed
  if (age > maxAgeMs) return false
  if (parsed - nowMs > maxFutureSkewMs) return false
  return true
}

export function isOutOfOrderEvent(
  latestProcessedAt: string | null | undefined,
  incomingEventAt: string | null | undefined
): boolean {
  if (!latestProcessedAt || !incomingEventAt) return false
  const latestMs = Date.parse(latestProcessedAt)
  const incomingMs = Date.parse(incomingEventAt)
  if (Number.isNaN(latestMs) || Number.isNaN(incomingMs)) return false
  return incomingMs < latestMs
}

export function resolveEnvironmentFromLocation(params: {
  locationId?: string | null
  sandboxLocationId?: string | null
  productionLocationId?: string | null
  fallbackMode?: string | null
}): 'sandbox' | 'production' {
  const { locationId, sandboxLocationId, productionLocationId, fallbackMode } = params
  if (locationId && productionLocationId && locationId === productionLocationId) {
    return 'production'
  }
  if (locationId && sandboxLocationId && locationId === sandboxLocationId) {
    return 'sandbox'
  }
  return fallbackMode === 'production' ? 'production' : 'sandbox'
}

export function isAuthorizedLocation(params: {
  locationId?: string | null
  environment: 'sandbox' | 'production'
  sandboxLocationId?: string | null
  productionLocationId?: string | null
}): boolean {
  const { locationId, environment, sandboxLocationId, productionLocationId } = params
  if (!locationId) return true // Some subscription/invoice events omit location_id at top-level
  const expected = environment === 'production' ? productionLocationId : sandboxLocationId
  if (!expected) return false
  return locationId === expected
}
