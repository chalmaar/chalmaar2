/**
 * POST /api/bookings/[id]/regenerate — reissue the pass for an APPROVED
 * booking (e.g. after the poster changed in the DB). Refreshes
 * pass_issued_at and returns the fresh image.
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import {
  getBookingById,
  getEventById,
  markPassIssued,
  SupabaseNotConfiguredError,
} from '@/lib/db'
import { generatePass } from '@/lib/pass-generator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthed(req))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }
  const { id } = await params
  try {
    const booking = await getBookingById(id)
    if (!booking) {
      return NextResponse.json({ ok: false, error: 'BOOKING_NOT_FOUND' }, { status: 404 })
    }
    if (booking.status !== 'APPROVED') {
      return NextResponse.json(
        {
          ok: false,
          error: 'NOT_APPROVED',
          message: `Booking is ${booking.status} — approve it first.`,
        },
        { status: 409 }
      )
    }

    const event = await getEventById(booking.eventId)
    if (!event) {
      return NextResponse.json(
        {
          ok: false,
          error: 'EVENT_NOT_FOUND',
          message: 'The event for this booking no longer exists — cannot regenerate.',
        },
        { status: 503 }
      )
    }

    await markPassIssued(id)
    const { buffer } = await generatePass({
      bookingId: booking.id,
      name: booking.name,
      passTier: booking.passTier,
      quantity: booking.quantity,
      event,
    })
    const passDataUrl = `data:image/jpeg;base64,${buffer.toString('base64')}`

    const fresh = await getBookingById(id)
    return NextResponse.json({ ok: true, booking: fresh ?? booking, passDataUrl })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    console.error('[/api/bookings/regenerate] error:', err)
    return NextResponse.json(
      {
        ok: false,
        error: 'SERVER_ERROR',
        message: err instanceof Error ? err.message : undefined,
      },
      { status: 500 }
    )
  }
}
