/**
 * ════════════════════════════════════════════════════════════════════════════
 *  POST /api/scan/verify — gate check-in (ported from the Telegram photo-scan
 *  flow, now driven by the camera QR or manual lookup).
 *
 *  Body: { qr?: "<bookingId>:<hmac>", manual?: "<bookingId | phone>" }
 *
 *  Outcomes:
 *    VALID         — APPROVED, signature ok, first scan → marks checked_in
 *    ALREADY       — already checked in (returns booking + time)
 *    NOT_APPROVED  — PENDING (payment unverified) or REJECTED
 *    INVALID       — malformed QR / bad HMAC signature
 *    NOT_FOUND     — no booking matches
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import {
  getBookingById,
  getLatestBookingByPhone,
  checkInBooking,
  type Booking,
  SupabaseNotConfiguredError,
} from '@/lib/db'
import { validateSignedQrPayload } from '@/lib/qr-signing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!(await isAuthed(req))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as
    | { qr?: string; manual?: string }
    | null
  const qr = typeof body?.qr === 'string' ? body.qr.trim() : ''
  const manual = typeof body?.manual === 'string' ? body.manual.trim() : ''
  if (!qr && !manual) {
    return NextResponse.json(
      { ok: false, error: 'MISSING_INPUT', message: 'Provide a QR payload or a booking ID / phone.' },
      { status: 400 }
    )
  }

  try {
    let booking: Booking | null = null

    if (qr) {
      // ─── Camera path: verify the HMAC signature first ──────────────────────
      const validation = validateSignedQrPayload(qr)
      if (!validation.ok) {
        return NextResponse.json({
          ok: true,
          result: 'INVALID',
          message:
            validation.error === 'BAD_SIGNATURE'
              ? "This QR isn't a genuine event pass (signature mismatch)."
              : "This QR isn't a valid event pass (unexpected format).",
        })
      }
      booking = await getBookingById(validation.bookingId!)
    } else {
      // ─── Manual path: booking ID ('csn-…') or 10-digit phone ───────────────
      const digits = manual.replace(/\D/g, '')
      if (/^csn-/i.test(manual)) {
        booking = await getBookingById(manual.toLowerCase())
      } else if (digits.length === 12 && digits.startsWith('91')) {
        booking = await getLatestBookingByPhone(digits.slice(2))
      } else if (digits.length === 10) {
        booking = await getLatestBookingByPhone(digits)
      } else {
        booking = await getBookingById(manual.toLowerCase())
      }
    }

    if (!booking) {
      return NextResponse.json({
        ok: true,
        result: 'NOT_FOUND',
        message: 'No booking matches this QR / ID / phone.',
      })
    }

    if (booking.status === 'REJECTED') {
      return NextResponse.json({
        ok: true,
        result: 'NOT_APPROVED',
        message: 'This booking was REJECTED — entry denied.',
        booking,
      })
    }
    if (booking.status === 'PENDING') {
      return NextResponse.json({
        ok: true,
        result: 'NOT_APPROVED',
        message: 'Payment not verified yet — this booking is still PENDING.',
        booking,
      })
    }
    if (booking.checkedIn) {
      return NextResponse.json({
        ok: true,
        result: 'ALREADY',
        message: 'This pass was already used at the gate.',
        booking,
      })
    }

    // APPROVED + first scan → check in
    await checkInBooking(booking.id)
    const fresh = await getBookingById(booking.id)
    return NextResponse.json({
      ok: true,
      result: 'VALID',
      message: 'Pass verified. Guest checked in.',
      booking: fresh ?? booking,
    })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    console.error('[/api/scan/verify] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
