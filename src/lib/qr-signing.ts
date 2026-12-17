/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/qr-signing.ts — signed-QR helpers (ported from the public site's
 *  pass-generator so both projects produce and validate identical payloads).
 *
 *  Payload format: "<bookingId>:<hmac>" where hmac = first 16 hex chars of
 *  HMAC-SHA256(bookingId, QR_SIGNING_SECRET).
 * ════════════════════════════════════════════════════════════════════════════
 */

import crypto from 'node:crypto'

function getSigningSecret(): string {
  const secret = process.env.QR_SIGNING_SECRET?.trim()
  if (!secret) {
    throw new Error('QR_SIGNING_SECRET not set — cannot sign/verify QR codes.')
  }
  return secret
}

/** Compute the first 16 hex chars of HMAC-SHA256(bookingId, secret). */
export function signBookingId(bookingId: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(bookingId)
    .digest('hex')
    .slice(0, 16)
}

/** Build the QR-encodable string: "<bookingId>:<hmac>". */
export function buildSignedQrPayload(bookingId: string): string {
  return `${bookingId}:${signBookingId(bookingId)}`
}

export interface QrValidation {
  ok: boolean
  bookingId?: string
  error?: 'MALFORMED' | 'BAD_SIGNATURE'
}

/** Validate a decoded QR payload. Returns bookingId on success. */
export function validateSignedQrPayload(raw: string): QrValidation {
  const parts = raw.split(':')
  if (parts.length !== 2) {
    return { ok: false, error: 'MALFORMED' }
  }
  const [bookingId, providedHmac] = parts
  if (!bookingId || !providedHmac) {
    return { ok: false, error: 'MALFORMED' }
  }
  const expectedHmac = signBookingId(bookingId)
  if (
    providedHmac.length !== expectedHmac.length ||
    !crypto.timingSafeEqual(Buffer.from(providedHmac), Buffer.from(expectedHmac))
  ) {
    return { ok: false, error: 'BAD_SIGNATURE' }
  }
  return { ok: true, bookingId }
}
