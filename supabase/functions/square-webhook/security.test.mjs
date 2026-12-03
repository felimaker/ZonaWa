import test from 'node:test'
import assert from 'node:assert/strict'
import {
  timingSafeEqual,
  computeSquareSignature,
  verifySquareSignature,
  isEventTimestampValid,
  isOutOfOrderEvent,
  resolveEnvironmentFromLocation,
  isAuthorizedLocation,
} from './security.ts'

const TEST_KEY = 'test-square-signature-key-12345'
const TEST_URL = 'https://dcdgsyhdspjhxekrazfb.supabase.co/functions/v1/square-webhook'
const SAMPLE_BODY = JSON.stringify({
  merchant_id: 'ML123456',
  type: 'payment.updated',
  event_id: 'evt_test_001',
  created_at: '2026-11-30T12:00:00Z',
  data: {
    type: 'payment',
    id: 'pay_test_001',
    object: {
      payment: {
        id: 'pay_test_001',
        location_id: 'LX1S9SMMRPW1P',
        status: 'COMPLETED',
      },
    },
  },
})

test('timingSafeEqual compares strings in constant time', () => {
  assert.equal(timingSafeEqual('abc123', 'abc123'), true)
  assert.equal(timingSafeEqual('abc123', 'abc124'), false)
  assert.equal(timingSafeEqual('abc123', 'abc1234'), false)
  assert.equal(timingSafeEqual('', ''), true)
})

test('verifySquareSignature accepts a valid HMAC-SHA256 signature', async () => {
  const validSig = await computeSquareSignature(TEST_KEY, TEST_URL, SAMPLE_BODY)
  const ok = await verifySquareSignature({
    signatureHeader: validSig,
    signatureKey: TEST_KEY,
    notificationUrl: TEST_URL,
    rawBody: SAMPLE_BODY,
  })
  assert.equal(ok, true)
})

test('verifySquareSignature rejects tampered body', async () => {
  const validSig = await computeSquareSignature(TEST_KEY, TEST_URL, SAMPLE_BODY)
  const tamperedBody = SAMPLE_BODY.replace('COMPLETED', 'FAILED')
  const ok = await verifySquareSignature({
    signatureHeader: validSig,
    signatureKey: TEST_KEY,
    notificationUrl: TEST_URL,
    rawBody: tamperedBody,
  })
  assert.equal(ok, false)
})

test('verifySquareSignature rejects wrong notification URL', async () => {
  const validSig = await computeSquareSignature(TEST_KEY, TEST_URL, SAMPLE_BODY)
  const ok = await verifySquareSignature({
    signatureHeader: validSig,
    signatureKey: TEST_KEY,
    notificationUrl: 'https://evil.example.com/functions/v1/square-webhook',
    rawBody: SAMPLE_BODY,
  })
  assert.equal(ok, false)
})

test('verifySquareSignature rejects missing or invalid signature header or key', async () => {
  const validSig = await computeSquareSignature(TEST_KEY, TEST_URL, SAMPLE_BODY)

  assert.equal(
    await verifySquareSignature({
      signatureHeader: null,
      signatureKey: TEST_KEY,
      notificationUrl: TEST_URL,
      rawBody: SAMPLE_BODY,
    }),
    false
  )

  assert.equal(
    await verifySquareSignature({
      signatureHeader: 'invalid-base64-signature',
      signatureKey: TEST_KEY,
      notificationUrl: TEST_URL,
      rawBody: SAMPLE_BODY,
    }),
    false
  )

  assert.equal(
    await verifySquareSignature({
      signatureHeader: validSig,
      signatureKey: undefined,
      notificationUrl: TEST_URL,
      rawBody: SAMPLE_BODY,
    }),
    false
  )
})

test('isEventTimestampValid enforces replay protection window', () => {
  const now = Date.parse('2026-11-30T12:00:00Z')

  // Fresh event (30 seconds ago) -> valid
  assert.equal(isEventTimestampValid('2026-11-30T11:59:30Z', now), true)

  // Stale replay (>5 minutes old) -> rejected
  assert.equal(isEventTimestampValid('2026-11-30T11:54:00Z', now), false)

  // Future skew (>60 seconds ahead) -> rejected
  assert.equal(isEventTimestampValid('2026-11-30T12:02:00Z', now), false)

  // Missing or malformed timestamp -> rejected
  assert.equal(isEventTimestampValid(undefined, now), false)
  assert.equal(isEventTimestampValid('not-a-date', now), false)
})

test('isOutOfOrderEvent detects older timestamps than latest processed', () => {
  assert.equal(
    isOutOfOrderEvent('2026-11-30T12:05:00Z', '2026-11-30T12:00:00Z'),
    true
  )
  assert.equal(
    isOutOfOrderEvent('2026-11-30T12:00:00Z', '2026-11-30T12:05:00Z'),
    false
  )
  assert.equal(
    isOutOfOrderEvent('2026-11-30T12:00:00Z', '2026-11-30T12:00:00Z'),
    false
  )
  assert.equal(isOutOfOrderEvent(null, '2026-11-30T12:00:00Z'), false)
})

test('resolveEnvironmentFromLocation and isAuthorizedLocation separate sandbox and production', () => {
  const sandboxLoc = 'LX1S9SMMRPW1P'
  const prodLoc = 'LPAW66Z6TTF1Y'

  assert.equal(
    resolveEnvironmentFromLocation({
      locationId: sandboxLoc,
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
      fallbackMode: 'production',
    }),
    'sandbox'
  )

  assert.equal(
    resolveEnvironmentFromLocation({
      locationId: prodLoc,
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
      fallbackMode: 'sandbox',
    }),
    'production'
  )

  assert.equal(
    isAuthorizedLocation({
      locationId: sandboxLoc,
      environment: 'sandbox',
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
    }),
    true
  )

  assert.equal(
    isAuthorizedLocation({
      locationId: 'L_UNKNOWN_TENANT',
      environment: 'production',
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
    }),
    false
  )

  // Events without location_id (e.g. some subscription/customer events) are allowed to pass location check
  assert.equal(
    isAuthorizedLocation({
      locationId: null,
      environment: 'production',
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
    }),
    true
  )
})
