/**
 * ════════════════════════════════════════════════════════════════════════════
 *  POST /api/bookings/[id]/approve — synchronous approve + pass generation.
 *
 *  Flow (all server-side):
 *    1. Session check
 *    2. Load booking (404) + its event (503 if gone)
 *    3. Set status APPROVED (unless already) + pass_issued_at = now
 *    4. Generate the pass image (event poster background + signed QR)
 *    5. Return { booking, passDataUrl } — the UI shows the image with
 *       Send via WhatsApp / Download buttons, exactly like the Telegram bot
 *       used to deliver the pass.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import {
  getBookingById,
  getEventById,
  updateBookingStatus,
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

    const event = await getEventById(booking.eventId)
    if (!event) {
      return NextResponse.json(
        {
          ok: false,
          error: 'EVENT_NOT_FOUND',
          message: 'The event for this booking no longer exists — cannot generate a pass.',
        },
        { status: 503 }
      )
    }

    if (booking.status !== 'APPROVED') {
      await updateBookingStatus(id, 'APPROVED')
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
    console.error('[/api/bookings/approve] error:', err)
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
