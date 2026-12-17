import { NextRequest, NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let cached: SupabaseClient | null = null
function getSupabase() {
  if (cached) return cached
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase env vars missing')
  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cached
}

function mapBooking(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    passTier: String(r.pass_tier),
    quantity: Number(r.quantity),
    status: String(r.status) as 'PENDING' | 'APPROVED' | 'REJECTED',
    checkedIn: Boolean(r.checked_in),
    checkedInAt: (r.checked_in_at as string | null) ?? null,
    passIssuedAt: (r.pass_issued_at as string | null) ?? null,
  }
}

// Manual lookup (by booking ID or phone)
export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get('q')?.trim()
    if (!q) {
      return NextResponse.json({ ok: false, error: 'Missing query' }, { status: 400 })
    }

    const supabase = getSupabase()

    let { data } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', q)
      .maybeSingle()

    if (!data) {
      const res = await supabase
        .from('bookings')
        .select('*')
        .eq('phone', q)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      data = res.data
    }

    if (!data) {
      return NextResponse.json({ ok: false, error: 'Booking not found' }, { status: 404 })
    }

    return NextResponse.json({ ok: true, booking: mapBooking(data) })
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'Server error' },
      { status: 500 }
    )
  }
}

// Check-in (atomic: 1 update first, fallback select only if needed)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : ''
    if (!bookingId) {
      return NextResponse.json({ ok: false, error: 'Missing bookingId' }, { status: 400 })
    }

    const supabase = getSupabase()
    const now = new Date().toISOString()

    // Single atomic update — only succeeds if APPROVED and not already checked in
    const { data: updated, error: updErr } = await supabase
      .from('bookings')
      .update({ checked_in: true, checked_in_at: now })
      .eq('id', bookingId)
      .eq('status', 'APPROVED')
      .eq('checked_in', false)
      .select('*')
      .maybeSingle()

    if (!updErr && updated) {
      return NextResponse.json({
        ok: true,
        alreadyCheckedIn: false,
        booking: mapBooking(updated),
      })
    }

    // Fallback: find out why (not found / not approved / already checked in)
    const { data: existing, error: fetchErr } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return NextResponse.json({ ok: false, error: 'Booking not found' }, { status: 404 })
    }

    if (existing.status !== 'APPROVED') {
      return NextResponse.json(
        {
          ok: false,
          error: `Booking is ${existing.status} — cannot check in.`,
          booking: mapBooking(existing),
        },
        { status: 400 }
      )
    }

    if (existing.checked_in) {
      return NextResponse.json({
        ok: true,
        alreadyCheckedIn: true,
        booking: mapBooking(existing),
      })
    }

    return NextResponse.json({ ok: false, error: 'Check-in failed' }, { status: 500 })
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'Server error' },
      { status: 500 }
    )
  }
}
