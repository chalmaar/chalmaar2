/**
 * ════════════════════════════════════════════════════════════════════════════
 *  scripts/test.mjs — CSN Ops unit tests.
 *
 *  Run with:  bun scripts/test.mjs
 *
 *  Groups:
 *    A. TOTP        — RFC 4648 base32 + RFC 6238 SHA-1 test vectors
 *    B. JWT session — sign/verify roundtrip, tamper + expiry rejection
 *    C. QR signing  — HMAC roundtrip, tamper + malformed rejection
 *    D. Pass image  — 1200×1500 JPEG generation + QR decode roundtrip
 * ════════════════════════════════════════════════════════════════════════════
 */

process.env.QR_SIGNING_SECRET ||= 'test-only-signing-secret-0123456789abcdef'
// RFC 6238 reference secret: ASCII "12345678901234567890"
process.env.SCANNER_TOTP_SECRET ||= 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

let passed = 0
let failed = 0
const failures = []

async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  OK  ${name}`)
  } catch (err) {
    failed++
    failures.push({ name, err })
    console.log(`  XX  ${name} — ${err instanceof Error ? err.message : String(err)}`)
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed')
}

// ── Imports (bun transpiles TS on the fly) ──────────────────────────────────
const { base32Decode, totpCode, verifyTotp } = await import('../src/lib/totp.ts')
const { signSessionJwt, verifySessionJwt } = await import('../src/lib/jwt.ts')
const { signBookingId, buildSignedQrPayload, validateSignedQrPayload } =
  await import('../src/lib/qr-signing.ts')
const { generatePass } = await import('../src/lib/pass-generator.ts')
const sharp = (await import('sharp')).default

const syntheticEvent = {
  id: '00000000-0000-0000-0000-000000000000',
  slug: 'test',
  title: 'BOILER ROOM',
  date: '2026-12-25',
  time: '7:00 PM Onwards',
  venue: 'UNAA Sky Bar, Beed Bypass Road, Chh. Sambhajinagar',
  description: 'Synthetic test event',
  phone1: '9923973380',
  phone2: '8180044118',
  posterUrl: '',
  prices: { 'Male Pass': 2000, 'Couple Pass': 2500, 'Female Pass': 1000 },
  theme: { bg: '#07130D', panel: '#0C2318', gold: '#D4AF37', red: '#C8102E', cream: '#FFF6E3', ink: '#0B1D13' },
  active: true,
  createdAt: new Date().toISOString(),
}

console.log('\n== A. TOTP — RFC 4648 base32 + RFC 6238 vectors ==\n')

await test('A1. base32Decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ") = "12345678901234567890"', () => {
  const buf = base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert(buf.toString('ascii') === '12345678901234567890', `got "${buf.toString('ascii')}"`)
})

await test('A2. RFC 6238 SHA-1 vectors (6-digit truncation)', () => {
  const secret = base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  // RFC 8-digit vectors → mod 1e6 with 6-digit padding
  assert(totpCode(secret, 1) === '287082', `T=59: ${totpCode(secret, 1)}`)
  assert(totpCode(secret, 37037036) === '081804', `T=1111111109: ${totpCode(secret, 37037036)}`)
  assert(totpCode(secret, 41152263) === '005924', `T=1234567890: ${totpCode(secret, 41152263)}`)
  assert(totpCode(secret, 66666666) === '279037', `T=2000000000: ${totpCode(secret, 66666666)}`)
  assert(totpCode(secret, 666666666) === '353130', `T=20000000000: ${totpCode(secret, 666666666)}`)
})

await test('A3. verifyTotp accepts current code (+/-1 step) and rejects wrong code', () => {
  const secret = process.env.SCANNER_TOTP_SECRET
  const counter = Math.floor(Date.now() / 1000 / 30)
  const current = totpCode(base32Decode(secret), counter)
  assert(verifyTotp(secret, current), 'current code must verify')
  assert(verifyTotp(secret, totpCode(base32Decode(secret), counter - 1)), 'previous step must verify (drift)')
  assert(verifyTotp(secret, totpCode(base32Decode(secret), counter + 1)), 'next step must verify (drift)')
  const wrong = current === '123456' ? '654321' : '123456'
  assert(!verifyTotp(secret, wrong), 'wrong code must fail')
  assert(!verifyTotp(secret, '12ab56'), 'non-digit code must fail')
  assert(!verifyTotp(secret, ''), 'empty code must fail')
})

console.log('\n== B. JWT session ==\n')

await test('B1. Sign + verify roundtrip', async () => {
  const token = await signSessionJwt('secret-abc', 3600)
  assert(await verifySessionJwt(token, 'secret-abc'), 'valid token must verify')
})

await test('B2. Wrong secret, tampered payload, and expired token all fail', async () => {
  const token = await signSessionJwt('secret-abc', 3600)
  assert(!(await verifySessionJwt(token, 'secret-OTHER')), 'wrong secret must fail')
  const parts = token.split('.')
  const tampered = `${parts[0]}.${parts[1]}.AAAA${parts[2].slice(4)}`
  assert(!(await verifySessionJwt(tampered, 'secret-abc')), 'tampered signature must fail')
  const expired = await signSessionJwt('secret-abc', -10)
  assert(!(await verifySessionJwt(expired, 'secret-abc')), 'expired token must fail')
  assert(!(await verifySessionJwt('garbage', 'secret-abc')), 'garbage must fail')
})

console.log('\n== C. QR signing ==\n')

await test('C1. HMAC signature is deterministic + 16 hex chars', () => {
  const a = signBookingId('csn-abc123')
  const b = signBookingId('csn-abc123')
  assert(a === b, 'same input must give same sig')
  assert(/^[0-9a-f]{16}$/.test(a), `expected 16 hex chars, got "${a}"`)
})

await test('C2. Signed QR payload round-trips', () => {
  const payload = buildSignedQrPayload('csn-xyz789')
  const v = validateSignedQrPayload(payload)
  assert(v.ok && v.bookingId === 'csn-xyz789', `validation failed: ${JSON.stringify(v)}`)
})

await test('C3. Tampered signature rejected (BAD_SIGNATURE)', () => {
  const payload = buildSignedQrPayload('csn-xyz789')
  const tampered = payload.slice(0, -1) + (payload.endsWith('0') ? '1' : '0')
  const v = validateSignedQrPayload(tampered)
  assert(!v.ok && v.error === 'BAD_SIGNATURE', `expected BAD_SIGNATURE, got ${JSON.stringify(v)}`)
})

await test('C4. Malformed payloads rejected (MALFORMED)', () => {
  for (const bad of ['', 'no-colon', 'a:b:c', ':123', 'abc:']) {
    const v = validateSignedQrPayload(bad)
    assert(!v.ok && v.error === 'MALFORMED', `"${bad}" should be MALFORMED`)
  }
})

console.log('\n== D. Pass image ==\n')

await test('D1. Pass generates 1200×1500 JPEG (fallback background)', async () => {
  const { buffer, mimeType } = await generatePass({
    bookingId: 'csn-test00001',
    name: 'Test Guest',
    passTier: 'Couple Pass',
    quantity: 2,
    event: syntheticEvent,
  })
  assert(mimeType === 'image/jpeg', 'expected image/jpeg')
  assert(buffer.length > 20_000, `pass too small (${buffer.length} bytes)`)
  const meta = await sharp(buffer).metadata()
  assert(meta.width === 1200 && meta.height === 1500, `expected 1200×1500, got ${meta.width}×${meta.height}`)
})

await test('D2. Pass QR decodes back to the signed payload', async () => {
  const jsQR = (await import('jsqr')).default
  const { buffer } = await generatePass({
    bookingId: 'csn-decode01',
    name: 'Decoder',
    passTier: 'Female Pass',
    quantity: 1,
    event: syntheticEvent,
  })
  const { data, info } = await sharp(buffer)
    .resize({ width: 1024, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
    inversionAttempts: 'attemptBoth',
  })
  assert(code?.data, 'QR not decodable from generated pass')
  const v = validateSignedQrPayload(code.data)
  assert(v.ok && v.bookingId === 'csn-decode01', `decoded QR invalid: ${code.data}`)
})

// ── Summary ─────────────────────────────────────────────────────────────────
console.log(`\n${'='.repeat(52)}`)
console.log(`  ${passed} passed, ${failed} failed`)
console.log('='.repeat(52))
if (failed > 0) process.exit(1)
