/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/jwt.ts — minimal HS256 JWT sign/verify for the admin session.
 *
 *  Implemented on Web Crypto (crypto.subtle) so the SAME code runs in:
 *    - src/middleware.ts  (edge runtime)
 *    - API route handlers (node runtime)
 *
 *  The signing secret is QR_SIGNING_SECRET (same value as the public site —
 *  it also signs pass QRs). Sessions live 12 hours in an httpOnly cookie.
 * ════════════════════════════════════════════════════════════════════════════
 */

const encoder = new TextEncoder()

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function importHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  )
}

export interface SessionClaims {
  sub: string
  iat: number
  exp: number
}

/** Create a signed session token: HS256 JWT with iat/exp. */
export async function signSessionJwt(
  secret: string,
  ttlSeconds: number,
  subject = 'admin'
): Promise<string> {
  const header = bytesToBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const now = Math.floor(Date.now() / 1000)
  const claims: SessionClaims = { sub: subject, iat: now, exp: now + ttlSeconds }
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify(claims)))
  const data = `${header}.${payload}`
  const sig = await crypto.subtle.sign(
    'HMAC',
    await importHmacKey(secret, ['sign']),
    encoder.encode(data)
  )
  return `${data}.${bytesToBase64Url(new Uint8Array(sig))}`
}

/** Verify signature + expiry. Returns true only for a valid, unexpired token. */
export async function verifySessionJwt(token: string, secret: string): Promise<boolean> {
  if (!token || !secret) return false
  const parts = token.split('.')
  if (parts.length !== 3) return false
  const [header, payload, signature] = parts
  let valid = false
  try {
    valid = await crypto.subtle.verify(
      'HMAC',
      await importHmacKey(secret, ['verify']),
      base64UrlToBytes(signature),
      encoder.encode(`${header}.${payload}`)
    )
  } catch {
    return false
  }
  if (!valid) return false
  try {
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload))) as SessionClaims
    if (typeof claims.exp !== 'number') return false
    return claims.exp > Math.floor(Date.now() / 1000)
  } catch {
    return false
  }
}
