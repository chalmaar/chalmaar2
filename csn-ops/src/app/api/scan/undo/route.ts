/**
 * POST /api/scan/undo — undo a gate check-in (mistapped QR, guest stepping
 * out, wrong booking marked). Body: { bookingId }.
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import {
  getBookingById,
  uncheckInBooking,
  SupabaseNotConfiguredError,
} from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!(await isAuthed(req))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as { bookingId?: string } | null
  const bookingId = typeof body?.bookingId === 'string' ? body.bookingId.trim() : ''
  if (!bookingId) {
    return NextResponse.json({ ok: false, error: 'MISSING_INPUT' }, { status: 400 })
  }

  try {
    const booking = await getBookingById(bookingId)
    if (!booking) {
      return NextResponse.json({ ok: false, error: 'BOOKING_NOT_FOUND' }, { status: 404 })
    }
    await uncheckInBooking(bookingId)
    const fresh = await getBookingById(bookingId)
    return NextResponse.json({ ok: true, booking: fresh ?? booking })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    console.error('[/api/scan/undo] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
