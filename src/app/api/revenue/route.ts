/**
 * ════════════════════════════════════════════════════════════════════════════
 *  GET /api/revenue — Expected / Confirmed / Pending totals + per-tier
 *  breakdown. Manual refresh only (the page polls nothing).
 *
 *    Confirmed = Σ expected_amount of APPROVED bookings
 *    Pending   = Σ expected_amount of PENDING bookings
 *    Expected  = Confirmed + Pending
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import { isAuthed } from '@/lib/auth'
import { getAllBookings, getActiveEvent, SupabaseNotConfiguredError } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (!(await isAuthed(req))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }
  try {
    const bookings = await getAllBookings()
    const activeEvent = await getActiveEvent().catch(() => null)

    let confirmed = 0
    let pending = 0
    let approvedCount = 0
    let pendingCount = 0
    let checkedInCount = 0
    let rejectedCount = 0

    const tierMap = new Map<
      string,
      {
        tier: string
        approvedCount: number
        approvedAmount: number
        pendingCount: number
        pendingAmount: number
      }
    >()
    const entryFor = (tier: string) => {
      let e = tierMap.get(tier)
      if (!e) {
        e = { tier, approvedCount: 0, approvedAmount: 0, pendingCount: 0, pendingAmount: 0 }
        tierMap.set(tier, e)
      }
      return e
    }

    for (const b of bookings) {
      if (b.checkedIn) checkedInCount++
      if (b.status === 'APPROVED') {
        approvedCount++
        confirmed += b.expectedAmount
        const e = entryFor(b.passTier)
        e.approvedCount++
        e.approvedAmount += b.expectedAmount
      } else if (b.status === 'PENDING') {
        pendingCount++
        pending += b.expectedAmount
        const e = entryFor(b.passTier)
        e.pendingCount++
        e.pendingAmount += b.expectedAmount
      } else {
        rejectedCount++
      }
    }

    const tiers = Array.from(tierMap.values()).sort(
      (a, b) => b.approvedAmount + b.pendingAmount - (a.approvedAmount + a.pendingAmount)
    )

    return NextResponse.json({
      ok: true,
      eventTitle: activeEvent?.title ?? null,
      eventDate: activeEvent?.date ?? null,
      totals: {
        expected: confirmed + pending,
        confirmed,
        pending,
        approvedCount,
        pendingCount,
        checkedInCount,
        rejectedCount,
      },
      tiers,
    })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    console.error('[/api/revenue] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
