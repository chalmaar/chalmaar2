'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { BookingView } from '@/lib/types'
import { PASS_MESSAGE, inr, istDate, istDateTime, waLink } from '@/lib/format'

interface PassModal {
  booking: BookingView
  passDataUrl: string
  heading: string
}

export default function BookingsClient() {
  const [bookings, setBookings] = useState<BookingView[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const [modal, setModal] = useState<PassModal | null>(null)

  // filters
  const [status, setStatus] = useState('ALL')
  const [tier, setTier] = useState('ALL')
  const [date, setDate] = useState('')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/bookings')
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`)
      setBookings(data.bookings || [])
      setPendingCount(data.pendingCount || 0)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bookings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Live pending-count poll (tab title only — light request every 10s).
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const res = await fetch('/api/bookings?count=1')
        const data = await res.json().catch(() => null)
        if (res.ok && data?.ok) setPendingCount(data.pendingCount || 0)
      } catch {
        // network blip — try again next tick
      }
    }, 10_000)
    return () => clearInterval(t)
  }, [])

  // Tab title = live notification, e.g. "Bookings (3)".
  useEffect(() => {
    document.title = pendingCount > 0 ? `Bookings (${pendingCount})` : 'Bookings — CSN Ops'
  }, [pendingCount])

  const tiers = useMemo(
    () => Array.from(new Set(bookings.map((b) => b.passTier))).sort(),
    [bookings]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return bookings.filter((b) => {
      if (status !== 'ALL' && b.status !== status) return false
      if (tier !== 'ALL' && b.passTier !== tier) return false
      if (date && istDate(b.createdAt) !== date) return false
      if (q) {
        const hay = `${b.name} ${b.phone} ${b.utr} ${b.id}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [bookings, status, tier, date, query])

  const counts = useMemo(
    () => ({
      pending: bookings.filter((b) => b.status === 'PENDING').length,
      approved: bookings.filter((b) => b.status === 'APPROVED').length,
      rejected: bookings.filter((b) => b.status === 'REJECTED').length,
    }),
    [bookings]
  )

  async function action(b: BookingView, kind: 'approve' | 'reject' | 'regenerate') {
    if (
      kind === 'reject' &&
      !confirm(`Reject the booking from ${b.name} (${b.passTier} × ${b.quantity})?`)
    ) {
      return
    }
    setActionBusy(b.id)
    try {
      const res = await fetch(`/api/bookings/${b.id}/${kind}`, { method: 'POST' })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        throw new Error(data?.message || data?.error || `HTTP ${res.status}`)
      }
      if (data.passDataUrl) {
        setModal({
          booking: data.booking,
          passDataUrl: data.passDataUrl,
          heading: kind === 'approve' ? 'Pass approved and generated' : 'Pass regenerated',
        })
      }
      await load()
    } catch (e) {
      alert(e instanceof Error ? `Action failed: ${e.message}` : 'Action failed')
    } finally {
      setActionBusy(null)
    }
  }

  async function downloadPass() {
    if (!modal) return
    try {
      const blob = await (await fetch(modal.passDataUrl)).blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `csn-pass-${modal.booking.id}.jpg`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(a.href)
    } catch {
      alert('Could not download — long-press the image above to save it instead.')
    }
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Bookings</h1>
        <span className="pill pill-PENDING">{counts.pending} pending</span>
        <span className="pill pill-APPROVED">{counts.approved} approved</span>
        <span className="pill pill-REJECTED">{counts.rejected} rejected</span>
        <div className="spacer" />
        <button className="btn btn-sm" onClick={load}>
          Refresh
        </button>
      </div>

      {error && <div className="banner banner-error">{error}</div>}

      <div className="filters">
        <select
          className="select"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="ALL">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select className="select" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="ALL">All tiers</option>
          {tiers.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          className="input"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <input
          className="input"
          style={{ flex: 1, minWidth: 180 }}
          placeholder="Search name, phone, UTR or booking ID…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="muted">Loading bookings…</div>
      ) : filtered.length === 0 ? (
        <div className="card muted">No bookings match the current filters.</div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Booking</th>
                <th>Guest</th>
                <th>Tier</th>
                <th>Amount</th>
                <th>UTR</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => (
                <tr key={b.id}>
                  <td>
                    <div className="mono" style={{ fontSize: 12.5 }}>{b.id}</div>
                    <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                      {istDateTime(b.createdAt)}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{b.name}</div>
                    <div className="muted mono" style={{ fontSize: 12 }}>{b.phone}</div>
                  </td>
                  <td>
                    {b.passTier} × {b.quantity}
                  </td>
                  <td className="mono">{inr(b.expectedAmount)}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{b.utr}</td>
                  <td>
                    <span className={`pill pill-${b.status}`}>{b.status}</span>
                    {b.passIssuedAt && (
                      <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                        pass {istDateTime(b.passIssuedAt)}
                      </div>
                    )}
                    {b.checkedIn && (
                      <div style={{ color: '#7fe0a8', fontSize: 11.5, marginTop: 2 }}>
                        checked in
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(b.status === 'PENDING' || b.status === 'REJECTED') && (
                        <button
                          className="btn btn-gold btn-sm"
                          disabled={actionBusy === b.id}
                          onClick={() => action(b, 'approve')}
                        >
                          Approve
                        </button>
                      )}
                      {b.status === 'PENDING' && (
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={actionBusy === b.id}
                          onClick={() => action(b, 'reject')}
                        >
                          Reject
                        </button>
                      )}
                      {b.status === 'APPROVED' && (
                        <>
                          <button
                            className="btn btn-sm"
                            disabled={actionBusy === b.id}
                            onClick={() => action(b, 'regenerate')}
                          >
                            Regenerate
                          </button>
                          <a
                            className="btn btn-sm"
                            href={waLink(b.phone, PASS_MESSAGE)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            WhatsApp
                          </a>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div className="overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 800, marginBottom: 12 }}>{modal.heading}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={modal.passDataUrl} alt={`Pass for ${modal.booking.name}`} />
            <div
              className="muted"
              style={{ marginTop: 10, fontSize: 12.5, textAlign: 'center' }}
            >
              {modal.booking.name} · {modal.booking.passTier} ×{' '}
              {modal.booking.quantity} · {modal.booking.id}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                marginTop: 14,
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <a
                className="btn btn-gold"
                href={waLink(modal.booking.phone, PASS_MESSAGE)}
                target="_blank"
                rel="noreferrer"
              >
                Send via WhatsApp
              </a>
              <button className="btn" onClick={downloadPass}>
                Download
              </button>
              <button className="btn btn-ghost" onClick={() => setModal(null)}>
                Close
              </button>
            </div>
            <div
              className="muted"
              style={{ fontSize: 11.5, marginTop: 12, textAlign: 'center' }}
            >
              WhatsApp cannot attach the image automatically — tap Send via WhatsApp,
              then attach the pass shown above before sending.
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
