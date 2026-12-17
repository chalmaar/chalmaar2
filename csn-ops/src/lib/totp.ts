/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/totp.ts — RFC 6238 TOTP verification (SHA-1, 30s step, 6 digits)
 *  with RFC 4648 base32 secret decoding.
 *
 *  Used ONLY server-side (node runtime) to verify the single shared admin
 *  login code against SCANNER_TOTP_SECRET. Accepts codes from the current
 *  and adjacent 30-second windows (±1) to absorb clock drift.
 * ════════════════════════════════════════════════════════════════════════════
 */

import crypto from 'node:crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** Decode an RFC 4648 base32 string (padding and spaces tolerated). */
export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=]/g, '')
  if (!clean.length) throw new Error('Empty base32 secret')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch)
    if (idx === -1) throw new Error(`Invalid base32 character: ${ch}`)
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/** Compute the numeric TOTP code for a secret buffer at a given counter. */
export function totpCode(secret: Buffer, counter: number, digits = 6): string {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const hmac = crypto.createHmac('sha1', secret).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  return String(binary % 10 ** digits).padStart(digits, '0')
}

/**
 * Verify a 6-digit code against the base32 secret.
 * window=1 accepts codes from the previous/current/next 30s step.
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  window = 1,
  timeStepSec = 30
): boolean {
  const clean = (code || '').replace(/\D/g, '')
  if (clean.length !== 6) return false
  let secret: Buffer
  try {
    secret = base32Decode(secretBase32)
  } catch {
    return false
  }
  if (!secret.length) return false
  const counter = Math.floor(Date.now() / 1000 / timeStepSec)
  const provided = Buffer.from(clean)
  for (let i = counter - window; i <= counter + window; i++) {
    const expected = Buffer.from(totpCode(secret, i))
    if (expected.length === provided.length && crypto.timingSafeEqual(expected, provided)) {
      return true
    }
  }
  return false
}
