'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { BookingView } from '@/lib/types'
import { istDateTime } from '@/lib/format'

export default function GuestsClient() {
  const [bookings, setBookings] = useState<BookingView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/bookings')
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`)
      setBookings(data.bookings || [])
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load guests')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Approved bookings only — that's the guest list.
  const guests = useMemo(() => bookings.filter((b) => b.status === 'APPROVED'), [bookings])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return guests
    return guests.filter((g) =>
      `${g.name} ${g.phone} ${g.id}`.toLowerCase().includes(q)
    )
  }, [guests, query])

  const checkedInCount = useMemo(
    () => filtered.filter((g) => g.checkedIn).length,
    [filtered]
  )

  function exportCsv() {
    const esc = (v: string | number | boolean | null) => {
      const s = v === null || v === undefined ? '' : String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = [
      'Booking ID',
      'Name',
      'Phone',
      'Tier',
      'Qty',
      'Amount',
      'Checked In',
      'Checked In At',
      'Pass Issued At',
    ]
    const lines = filtered.map((g) =>
      [
        g.id,
        g.name,
        g.phone,
        g.passTier,
        g.quantity,
        g.expectedAmount,
        g.checkedIn ? 'YES' : 'NO',
        g.checkedInAt ?? '',
        g.passIssuedAt ?? '',
      ]
        .map(esc)
        .join(',')
    )
    const csv = '\uFEFF' + header.join(',') + '\n' + lines.join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `csn-guests-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Guests</h1>
        <span className="pill pill-neutral">
          {filtered.length} guests · {checkedInCount} checked in
        </span>
        <div className="spacer" />
        <button className="btn btn-sm" onClick={exportCsv} disabled={filtered.length === 0}>
          Export CSV
        </button>
        <button className="btn btn-sm" onClick={load}>
          Refresh
        </button>
      </div>

      {error && <div className="banner banner-error">{error}</div>}

      <div className="filters">
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder="Search name, phone or booking ID…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="muted">Loading guests…</div>
      ) : filtered.length === 0 ? (
        <div className="card muted">No approved bookings yet.</div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Tier</th>
                <th>Qty</th>
                <th>Checked In</th>
                <th>Pass Issued</th>
                <th>Booking ID</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((g) => (
                <tr key={g.id}>
                  <td style={{ fontWeight: 600 }}>{g.name}</td>
                  <td className="mono">{g.phone}</td>
                  <td>{g.passTier}</td>
                  <td>{g.quantity}</td>
                  <td>
                    {g.checkedIn ? (
                      <>
                        <span className="pill pill-APPROVED">IN</span>
                        <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                          {istDateTime(g.checkedInAt)}
                        </div>
                      </>
                    ) : (
                      <span className="pill pill-neutral">Not yet</span>
                    )}
                  </td>
                  <td className="muted" style={{ fontSize: 12.5 }}>
                    {istDateTime(g.passIssuedAt)}
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>{g.id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
