'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter all 6 digits.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        router.replace('/bookings')
        return
      }
      setError(data?.message || data?.error || 'Sign-in failed. Try again.')
      setCode('')
    } catch {
      setError('Network error. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-wrap">
      <div className="login-card">
        <div className="brand" style={{ marginBottom: 18 }}>
          [ CSN SIGNATURE EVENTS ® ]
        </div>
        <h1 style={{ margin: '0 0 6px', fontSize: 24, letterSpacing: 1 }}>Ops Panel</h1>
        <p className="muted" style={{ margin: '0 0 20px' }}>
          Enter the 6-digit code from your authenticator app.
        </p>
        <form onSubmit={onSubmit}>
          <input
            className="input login-code"
            style={{ width: '100%', marginBottom: 14 }}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
          {error && <div className="banner banner-error">{error}</div>}
          <button className="btn btn-gold" style={{ width: '100%' }} disabled={busy}>
            {busy ? 'Checking…' : 'Sign In'}
          </button>
        </form>
        <p className="muted" style={{ fontSize: 11.5, marginTop: 18, marginBottom: 0 }}>
          Sessions last 12 hours. 5 wrong codes in 5 minutes locks the login temporarily.
        </p>
      </div>
    </main>
  )
}
