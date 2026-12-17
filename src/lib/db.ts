/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/db.ts — data access for the CSN ops panel.
 *
 *  Same Supabase Postgres project as the public booking site:
 *    events   — one row per event (title/date/tiers/poster/UPI/theme)
 *    bookings — full ledger, UTR-unique, status PENDING/APPROVED/REJECTED
 *    login_attempts — brute-force guard for the panel login (see auth.ts)
 *
 *  ENV VARS (see .env.example):
 *    NEXT_PUBLIC_SUPABASE_URL
 *    SUPABASE_SERVICE_ROLE_KEY — server-only, bypasses RLS
 * ════════════════════════════════════════════════════════════════════════════
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// ─── Errors ────────────────────────────────────────────────────────────────
export class SupabaseNotConfiguredError extends Error {
  code = 'SUPABASE_NOT_CONFIGURED' as const
  constructor() {
    super(
      'Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and ' +
        'SUPABASE_SERVICE_ROLE_KEY in .env.'
    )
  }
}

// ─── Client (service role, server-only, lazy singleton) ─────────────────────
let cachedClient: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) throw new SupabaseNotConfiguredError()
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cachedClient
}

// ─── Types ──────────────────────────────────────────────────────────────────
export type BookingStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface Event {
  id: string
  slug: string
  title: string
  date: string
  time: string
  venue: string
  description: string
  phone1: string
  phone2: string | null
  posterUrl: string
  prices: Record<string, number>
  theme: { bg?: string; panel?: string; gold?: string; red?: string; cream?: string; ink?: string } | null
  active: boolean
  createdAt: string
}

interface EventRow {
  id: string
  slug: string
  title: string
  date: string
  time: string
  venue: string
  description: string
  phone1: string
  phone2: string | null
  poster_url: string
  prices: Record<string, number>
  theme?: { bg?: string; panel?: string; gold?: string; red?: string; cream?: string; ink?: string } | null
  active: boolean
  created_at: string
}

function rowToEvent(r: EventRow): Event {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    date: r.date,
    time: r.time,
    venue: r.venue,
    description: r.description,
    phone1: r.phone1,
    phone2: r.phone2 ?? null,
    posterUrl: r.poster_url,
    prices: r.prices || {},
    theme: r.theme ?? null,
    active: r.active,
    createdAt: r.created_at,
  }
}

export interface Booking {
  id: string
  eventId: string
  eventTitle: string
  name: string
  phone: string
  passTier: string
  quantity: number
  expectedAmount: number
  utr: string
  status: BookingStatus
  passIssuedAt: string | null
  checkedIn: boolean
  checkedInAt: string | null
  createdAt: string
}

interface BookingRow {
  id: string
  event_id: string
  name: string
  phone: string
  pass_tier: string
  quantity: number
  expected_amount: number
  utr: string
  status: string
  pass_issued_at: string | null
  checked_in: boolean
  checked_in_at: string | null
  created_at: string
  events?: { title: string } | { title: string }[] | null
}

const BOOKING_SELECT =
  'id, event_id, name, phone, pass_tier, quantity, expected_amount, utr, status, pass_issued_at, checked_in, checked_in_at, created_at, events(title)'

function rowToBooking(r: BookingRow): Booking {
  // supabase-js returns the FK join either as an object or a 1-element array
  // depending on the query shape — handle both.
  const ev = r.events
  const eventTitle = Array.isArray(ev) ? ev[0]?.title ?? '' : ev?.title ?? ''
  return {
    id: r.id,
    eventId: r.event_id,
    eventTitle,
    name: r.name,
    phone: r.phone,
    passTier: r.pass_tier,
    quantity: r.quantity,
    expectedAmount: r.expected_amount,
    utr: r.utr,
    status: (r.status as BookingStatus) || 'PENDING',
    passIssuedAt: r.pass_issued_at ?? null,
    checkedIn: Boolean(r.checked_in),
    checkedInAt: r.checked_in_at ?? null,
    createdAt: r.created_at,
  }
}

// ─── Events ─────────────────────────────────────────────────────────────────
/** The currently live event (active=true), or null. */
export async function getActiveEvent(): Promise<Event | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('events')
    .select('*')
    .eq('active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? rowToEvent(data as EventRow) : null
}

/**
 * Look up an event by id. Passes belong to the event the booking was made
 * against — this keeps pass generation working even after that event was
 * closed or a newer event went live.
 */
export async function getEventById(eventId: string): Promise<Event | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? rowToEvent(data as EventRow) : null
}

// ─── Bookings ───────────────────────────────────────────────────────────────
export async function getBookingById(id: string): Promise<Booking | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('bookings')
    .select(BOOKING_SELECT)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? rowToBooking(data as unknown as BookingRow) : null
}

/** All bookings, newest first. */
export async function getAllBookings(): Promise<Booking[]> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('bookings')
    .select(BOOKING_SELECT)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw new Error(`Supabase: ${error.message}`)
  return (data || []).map((r) => rowToBooking(r as unknown as BookingRow))
}

/** Newest booking for a phone number — used by manual gate lookup. */
export async function getLatestBookingByPhone(phone: string): Promise<Booking | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('bookings')
    .select(BOOKING_SELECT)
    .eq('phone', phone)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? rowToBooking(data as unknown as BookingRow) : null
}

export async function updateBookingStatus(
  id: string,
  status: BookingStatus
): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db.from('bookings').update({ status }).eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

/** Mark a pass as (re)issued — used by Approve and Regenerate. */
export async function markPassIssued(id: string): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db
    .from('bookings')
    .update({ pass_issued_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

export async function checkInBooking(id: string): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db
    .from('bookings')
    .update({ checked_in: true, checked_in_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

/** Undo a gate check-in. */
export async function uncheckInBooking(id: string): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db
    .from('bookings')
    .update({ checked_in: false, checked_in_at: null })
    .eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}
