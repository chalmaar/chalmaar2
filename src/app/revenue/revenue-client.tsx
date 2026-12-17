'use client'

import { useCallback, useEffect, useState } from 'react'
import type { RevenueData } from '@/lib/types'
import { inr } from '@/lib/format'

export default function RevenueClient() {
  const [data, setData] = useState<RevenueData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updatedAt, setUpdatedAt] = useState<string>('')

  // MANUAL REFRESH ONLY — no auto-sync polling (per spec).
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/revenue')
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`)
      setData(json as RevenueData)
      setError('')
      setUpdatedAt(
        new Date().toLocaleTimeString('en-IN', { hour12: true })
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load revenue')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const t = data?.totals

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Revenue</h1>
        {data?.eventTitle && (
          <span className="pill pill-neutral">
            {data.eventTitle}
            {data.eventDate ? ` · ${data.eventDate}` : ''}
          </span>
        )}
        <div className="spacer" />
        {updatedAt && <span className="muted">Updated {updatedAt}</span>}
        <button className="btn btn-gold btn-sm" onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && <div className="banner banner-error">{error}</div>}

      {t && (
        <>
          <div className="stats">
            <div className="stat">
              <div className="label">Expected</div>
              <div className="value">{inr(t.expected)}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                approved + pending
              </div>
            </div>
            <div className="stat">
              <div className="label">Confirmed</div>
              <div className="value" style={{ color: '#7fe0a8' }}>
                {inr(t.confirmed)}
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {t.approvedCount} approved
              </div>
            </div>
            <div className="stat">
              <div className="label">Pending</div>
              <div className="value" style={{ color: '#ffcf8f' }}>
                {inr(t.pending)}
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {t.pendingCount} pending
              </div>
            </div>
            <div className="stat">
              <div className="label">Checked in</div>
              <div className="value">{t.checkedInCount}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                at the gate
              </div>
            </div>
          </div>

          {data.tiers.length === 0 ? (
            <div className="card muted">No bookings yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Tier</th>
                    <th>Approved</th>
                    <th>Approved ₹</th>
                    <th>Pending</th>
                    <th>Pending ₹</th>
                    <th>Total ₹</th>
                  </tr>
                </thead>
                <tbody>
                  {data.tiers.map((row) => (
                    <tr key={row.tier}>
                      <td style={{ fontWeight: 600 }}>{row.tier}</td>
                      <td>{row.approvedCount}</td>
                      <td className="mono" style={{ color: '#7fe0a8' }}>
                        {inr(row.approvedAmount)}
                      </td>
                      <td>{row.pendingCount}</td>
                      <td className="mono" style={{ color: '#ffcf8f' }}>
                        {inr(row.pendingAmount)}
                      </td>
                      <td className="mono">
                        {inr(row.approvedAmount + row.pendingAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {t.rejectedCount > 0 && (
            <div className="muted" style={{ marginTop: 10 }}>
              {t.rejectedCount} rejected booking{t.rejectedCount === 1 ? '' : 's'} are
              excluded from all totals.
            </div>
          )}
        </>
      )}

      {loading && !data && <div className="muted">Loading revenue…</div>}
    </div>
  )
}
