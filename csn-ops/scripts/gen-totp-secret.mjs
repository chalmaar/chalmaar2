/**
 * scripts/gen-totp-secret.mjs
 *
 * Prints a random base32 secret (RFC 4648) for the ops-panel TOTP login.
 *
 *   node scripts/gen-totp-secret.mjs
 *
 * Put the printed value in SCANNER_TOTP_SECRET (Vercel env var / .env),
 * then add the SAME string to your authenticator app:
 *   Google Authenticator → "+" → "Enter a setup key" → paste → Save.
 */
import crypto from 'node:crypto'

const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const bytes = crypto.randomBytes(20) // 160 bits → 32 base32 chars

let bits = 0
let value = 0
let out = ''
for (const byte of bytes) {
  value = (value << 8) | byte
  bits += 8
  while (bits >= 5) {
    out += A[(value >>> (bits - 5)) & 31]
    bits -= 5
  }
}
if (bits > 0) out += A[(value << (5 - bits)) & 31]

console.log(out)
