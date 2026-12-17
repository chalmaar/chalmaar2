/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/auth.ts — session helpers + login rate limiting (server-side).
 *
 *  Session: HS256 JWT signed with QR_SIGNING_SECRET in an httpOnly cookie,
 *  12-hour expiry. Middleware (edge) guards every route; every API route
 *  ALSO calls isAuthed() as defense in depth.
 *
 *  Rate limit: 5 failed logins per IP per 5 minutes, persisted in the
 *  `login_attempts` Supabase table (see supabase/admin-schema.sql).
 * ════════════════════════════════════════════════════════════════════════════
 */

import { verifySessionJwt } from './jwt'
import { getSupabaseAdmin } from './db'

export const SESSION_COOKIE = 'csn_admin_session'
export const SESSION_TTL_SECONDS = 12 * 60 * 60 // 12 hours

export const LOGIN_WINDOW_MS = 5 * 60 * 1000 // 5 minutes
export const LOGIN_MAX_FAILURES = 5

/** The JWT signing secret (QR_SIGNING_SECRET — shared with the public site). */
export function sessionSecret(): string | null {
  return process.env.QR_SIGNING_SECRET?.trim() || null
}

/** The TOTP verification secret. */
export function totpSecret(): string | null {
  return process.env.SCANNER_TOTP_SECRET?.trim() || null
}

/** Extract the session cookie value from a Request. */
export function getTokenFromRequest(req: Request): string | null {
  const header = req.headers.get('cookie') || ''
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const name = part.slice(0, idx).trim()
    if (name === SESSION_COOKIE) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim())
      } catch {
        return part.slice(idx + 1).trim()
      }
    }
  }
  return null
}

/** True when the request carries a valid, unexpired admin session. */
export async function isAuthed(req: Request): Promise<boolean> {
  const secret = sessionSecret()
  const token = getTokenFromRequest(req)
  if (!secret || !token) return false
  return verifySessionJwt(token, secret)
}

/** Best-effort client IP (Vercel sets x-forwarded-for / x-real-ip). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim() || 'unknown'
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

/** Failed logins for this IP inside the rate-limit window. Fails open (0). */
export async function loginFailuresInWindow(ip: string): Promise<number> {
  try {
    const since = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString()
    const db = getSupabaseAdmin()
    const { count, error } = await db
      .from('login_attempts')
      .select('*', { count: 'exact', head: true })
      .eq('ip', ip)
      .eq('success', false)
      .gt('created_at', since)
    if (error) {
      console.error('[auth] login_attempts query failed:', error.message)
      return 0
    }
    return count ?? 0
  } catch (err) {
    console.error('[auth] rate-limit check failed:', err)
    return 0
  }
}

/** Persist a login attempt. Opportunistically prunes rows older than a day. */
export async function recordLoginAttempt(ip: string, success: boolean): Promise<void> {
  try {
    const db = getSupabaseAdmin()
    await db.from('login_attempts').insert({ ip, success })
    if (Math.random() < 0.02) {
      await db
        .from('login_attempts')
        .delete()
        .lt('created_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString())
    }
  } catch (err) {
    console.error('[auth] recordLoginAttempt failed:', err)
  }
}
