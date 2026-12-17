/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/middleware.ts — guards EVERY route of the ops panel.
 *
 *  Public (no session):  "/" (login page), /api/login, /api/logout
 *  Everything else:      requires a valid session cookie (HS256 JWT signed
 *                        with QR_SIGNING_SECRET, 12h expiry).
 *
 *  Pages redirect to "/" when unauthenticated; API routes get a 401 JSON.
 *  A logged-in user opening "/" is redirected to /bookings — so /scan and
 *  the rest never prompt for a second login.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextRequest, NextResponse } from 'next/server'
import { verifySessionJwt } from '@/lib/jwt'

const SESSION_COOKIE = 'csn_admin_session'
const PUBLIC_PATHS = new Set(['/', '/api/login', '/api/logout'])

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  const secret = process.env.QR_SIGNING_SECRET?.trim() || ''
  const token = req.cookies.get(SESSION_COOKIE)?.value || ''
  let authed = false
  if (secret && token) {
    try {
      authed = await verifySessionJwt(token, secret)
    } catch {
      authed = false
    }
  }

  if (pathname === '/' && authed) {
    return NextResponse.redirect(new URL('/bookings', req.url))
  }

  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next()
  if (authed) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }
  return NextResponse.redirect(new URL('/', req.url))
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.svg|robots.txt).*)'],
}
