/**
 * POST /api/bookings/[id]/reject — set status REJECTED.
 * Scanner will refuse REJECTED bookings even if an old pass is still around.
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import {
  getBookingById,
  updateBookingStatus,
  SupabaseNotConfiguredError,
} from '@/lib/db'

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
    await updateBookingStatus(id, 'REJECTED')
    const fresh = await getBookingById(id)
    return NextResponse.json({ ok: true, booking: fresh ?? booking })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    console.error('[/api/bookings/reject] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
