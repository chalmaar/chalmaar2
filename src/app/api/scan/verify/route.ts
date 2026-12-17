import { NextRequest, NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const runtime = 'edge'
export const preferredRegion = 'bom1'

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

const encoder = new TextEncoder()

async function hmacBase64Url(id: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(id))
  const bytes = new Uint8Array(sig)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function verifyQrToken(token: string): Promise<string | null> {
  const trimmed = token.trim()
  if (!trimmed) return null

  // Accept new signed format: csn-xxxx.<sig> or csn-xxxx:<sig>
  const m = trimmed.match(/^(csn-[a-zA-Z0-9]+)[.:]([A-Za-z0-9_-]+)$/)
  if (m) {
    const id = m[1]
    const provided = m[2]
    const secret = process.env.QR_SIGNING_SECRET || ''
    if (!secret) return null
    const full = await hmacBase64Url(id, secret)
    const expected = full.slice(0, Math.max(12, provided.length))
    if (timingSafeEqualStr(expected, provided)) return id
    return null
  }

  // Optional temporary legacy support (turn off after regenerating passes)
  if (process.env.ALLOW_LEGACY_QR === 'true') {
    if (/^csn-[a-zA-Z0-9]+$/.test(trimmed)) return trimmed
    // old format with extra text: extract id only
    const legacy = trimmed.match(/^(csn-[a-zA-Z0-9]+)[.:]/)
    if (legacy) return legacy[1]
  }

  return null
}

let activeCache: { id: string | null; at: number } = { id: null, at: 0 }

async function getActiveEventId(supabase: SupabaseClient): Promise<string | null> {
  const now = Date.now()
  if (now - activeCache.at < 30_000) return activeCache.id
  const { data, error } = await supabase
    .from('events')
    .select('id')
    .eq('active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  activeCache = { id: error ? null : (data?.id ?? null), at: now }
  return activeCache.id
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

// Manual lookup (GET) — by booking ID or phone, current active event only
export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get('q')?.trim()
    if (!q) {
      return NextResponse.json({ ok: false, error: 'Missing query' }, { status: 400 })
    }

    const supabase = getSupabase()
    const activeId = await getActiveEventId(supabase)
    if (!activeId) {
      return NextResponse.json({ ok: false, error: 'No active event' }, { status: 404 })
    }

    let { data } = await supabase
      .from('bookings')
      .select('*')
      .eq('event_id', activeId)
      .eq('id', q)
      .maybeSingle()

    if (!data) {
      const res = await supabase
        .from('bookings')
        .select('*')
        .eq('event_id', activeId)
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

// Check-in (POST) — QR token OR manual booking ID
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const manual = body.manual === true
    const rawBookingId =
      typeof body.bookingId === 'string' ? body.bookingId.trim() : ''

    let bookingId: string | null = null

    if (token) {
      bookingId = await verifyQrToken(token)
      if (!bookingId) {
        return NextResponse.json(
          { ok: false, error: 'Invalid QR signature' },
          { status: 400 }
        )
      }
    } else if (manual && rawBookingId) {
      bookingId = rawBookingId
    } else {
      return NextResponse.json(
        { ok: false, error: 'Missing token' },
        { status: 400 }
      )
    }

    const supabase = getSupabase()
    const activeId = await getActiveEventId(supabase)
    if (!activeId) {
      return NextResponse.json({ ok: false, error: 'No active event' }, { status: 404 })
    }

    const now = new Date().toISOString()

    // Atomic check-in: only succeeds if APPROVED, not checked in, same active event
    const { data: updated, error: updErr } = await supabase
      .from('bookings')
      .update({ checked_in: true, checked_in_at: now })
      .eq('id', bookingId)
      .eq('event_id', activeId)
      .eq('status', 'APPROVED')
      .eq('checked_in', false)
      .select(
        'id, name, phone, pass_tier, quantity, status, checked_in, checked_in_at, pass_issued_at'
      )
      .maybeSingle()

    if (!updErr && updated) {
      return NextResponse.json({
        ok: true,
        alreadyCheckedIn: false,
        booking: mapBooking(updated),
      })
    }

    // Fallback to explain why
    const { data: existing, error: fetchErr } = await supabase
      .from('bookings')
      .select(
        'id, name, phone, pass_tier, quantity, status, checked_in, checked_in_at, pass_issued_at'
      )
      .eq('id', bookingId)
      .eq('event_id', activeId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return NextResponse.json(
        { ok: false, error: 'Booking not found for current event' },
        { status: 404 }
      )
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
