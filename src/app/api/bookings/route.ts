/**
 * ════════════════════════════════════════════════════════════════════════════
 *  GET /api/bookings — all bookings (newest first) + pending count.
 *
 *  Query: ?count=1 → lightweight { pendingCount } only. Used by the
 *  bookings page to poll the tab-title counter every 10s without
 *  transferring the full list.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import { getAllBookings, SupabaseNotConfiguredError } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (!(await isAuthed(req))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }
  try {
    const bookings = await getAllBookings()
    const pendingCount = bookings.filter((b) => b.status === 'PENDING').length
    if (new URL(req.url).searchParams.get('count') === '1') {
      return NextResponse.json({ ok: true, pendingCount })
    }
    return NextResponse.json({ ok: true, pendingCount, bookings })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    console.error('[/api/bookings] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
