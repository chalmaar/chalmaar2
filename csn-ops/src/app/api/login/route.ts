/**
 * ════════════════════════════════════════════════════════════════════════════
 *  POST /api/login — single TOTP login for the ops panel.
 *
 *  Body: { code: "<6 digits>" }
 *
 *  Flow:
 *    1. Require SCANNER_TOTP_SECRET + QR_SIGNING_SECRET (500 otherwise)
 *    2. Rate limit: ≥5 failed attempts for this IP in 5 min → 429
 *    3. Verify TOTP (±1 step). Fail → record attempt, 401 with attempts left
 *    4. Success → record attempt, set httpOnly session cookie (JWT, 12h)
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import { verifyTotp } from '@/lib/totp'
import { signSessionJwt } from '@/lib/jwt'
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  sessionSecret,
  totpSecret,
  clientIp,
  loginFailuresInWindow,
  recordLoginAttempt,
  LOGIN_MAX_FAILURES,
} from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const secret = sessionSecret()
  const totp = totpSecret()
  if (!secret || !totp) {
    return NextResponse.json(
      {
        ok: false,
        error: 'SERVER_NOT_CONFIGURED',
        message: 'Server not configured. Set SCANNER_TOTP_SECRET and QR_SIGNING_SECRET.',
      },
      { status: 500 }
    )
  }

  const body = (await req.json().catch(() => null)) as { code?: string } | null
  const code = typeof body?.code === 'string' ? body.code : ''
  if (!/^\s*\d{6}\s*$/.test(code)) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_INPUT', message: 'Enter the 6-digit code.' },
      { status: 400 }
    )
  }

  const ip = clientIp(req)

  // ─── Rate-limit check ──────────────────────────────────────────────────────
  const failures = await loginFailuresInWindow(ip)
  if (failures >= LOGIN_MAX_FAILURES) {
    return NextResponse.json(
      {
        ok: false,
        error: 'RATE_LIMITED',
        message: 'Too many failed attempts. Try again in 5 minutes.',
      },
      { status: 429 }
    )
  }

  // ─── TOTP verification ─────────────────────────────────────────────────────
  if (!verifyTotp(totp, code)) {
    await recordLoginAttempt(ip, false)
    const afterFail = await loginFailuresInWindow(ip)
    const remaining = Math.max(0, LOGIN_MAX_FAILURES - afterFail)
    return NextResponse.json(
      {
        ok: false,
        error: remaining > 0 ? 'INVALID_CODE' : 'RATE_LIMITED',
        message:
          remaining > 0
            ? `Invalid code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
            : 'Too many failed attempts. Try again in 5 minutes.',
      },
      { status: 401 }
    )
  }

  await recordLoginAttempt(ip, true)

  // ─── Issue session ─────────────────────────────────────────────────────────
  const token = await signSessionJwt(secret, SESSION_TTL_SECONDS)
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
  return res
}
