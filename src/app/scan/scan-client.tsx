'use client'

import { useEffect, useRef, useState } from 'react'

interface ScanBooking {
  id: string
  name: string
  phone: string
  passTier: string
  quantity: number
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  checkedIn: boolean
  checkedInAt: string | null
  passIssuedAt: string | null
}

function vibrate(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern)
    }
  } catch {
    // ignore
  }
}

export default function ScanClient() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanTimerRef = useRef<number | null>(null)
  const busyRef = useRef(false)
  const lastTokenRef = useRef('')
  const lastTokenAtRef = useRef(0)

  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [query, setQuery] = useState('')
  const [booking, setBooking] = useState<ScanBooking | null>(null)
  const [message, setMessage] = useState('')
  const [kind, setKind] = useState<'info' | 'ok' | 'warn' | 'err'>('info')
  const [loading, setLoading] = useState(false)
  const [checkingIn, setCheckingIn] = useState(false)

  function show(msg: string, k: 'info' | 'ok' | 'warn' | 'err' = 'info') {
    setMessage(msg)
    setKind(k)
  }

  async function processQrToken(token: string) {
    const t = token.trim()
    if (!t) return
    if (busyRef.current) return

    const now = Date.now()
    if (t === lastTokenRef.current && now - lastTokenAtRef.current < 5000) {
      return
    }

    busyRef.current = true
    lastTokenRef.current = t
    lastTokenAtRef.current = now
    setCheckingIn(true)
    setBooking(null)
    show('Checking in…', 'info')

    try {
      const res = await fetch('/api/scan/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: t }),
      })
      const text = await res.text()
      let j: Record<string, unknown>
      try {
        j = JSON.parse(text)
      } catch {
        show('Session expired. Reload and login again.', 'err')
        vibrate([100, 60, 100])
        return
      }

      const b = (j.booking as ScanBooking) || null
      if (b) setBooking(b)

      if (j.ok && !j.alreadyCheckedIn) {
        show('✅ Checked in successfully.', 'ok')
        vibrate(80)
      } else if (j.ok && j.alreadyCheckedIn) {
        show(
          `Already checked in${
            b?.checkedInAt ? ` at ${new Date(b.checkedInAt).toLocaleTimeString()}` : ''
          }.`,
          'warn'
        )
        vibrate([60, 40, 60])
      } else {
        show(String(j.error || 'Check-in failed.'), 'err')
        vibrate([120, 60, 120])
      }
    } catch {
      show('Network error while checking in.', 'err')
      vibrate([120, 60, 120])
    } finally {
      setCheckingIn(false)
      busyRef.current = false
    }
  }

  async function lookup(value: string) {
    const q = value.trim()
    if (!q) return
    if (busyRef.current) return
    busyRef.current = true
    setLoading(true)
    setBooking(null)
    show('Looking up booking…', 'info')

    try {
      const res = await fetch(`/api/scan/verify?q=${encodeURIComponent(q)}`, {
        credentials: 'include',
        cache: 'no-store',
      })
      const text = await res.text()
      let j: Record<string, unknown>
      try {
        j = JSON.parse(text)
      } catch {
        show('Session expired. Reload and login again.', 'err')
        return
      }

      if (!res.ok || !j.ok || !j.booking) {
        show(String(j.error || 'Booking not found.'), 'err')
        return
      }

      const b = j.booking as ScanBooking
      setBooking(b)

      if (b.status !== 'APPROVED') {
        show(`Booking is ${b.status} — cannot check in.`, 'err')
      } else if (b.checkedIn) {
        show(
          `Already checked in${
            b.checkedInAt ? ` at ${new Date(b.checkedInAt).toLocaleTimeString()}` : ''
          }.`,
          'warn'
        )
      } else {
        show('Approved booking found — tap Check In.', 'ok')
      }
    } catch {
      show('Network error while looking up booking.', 'err')
    } finally {
      setLoading(false)
      busyRef.current = false
    }
  }

  async function handleManualCheckIn() {
    if (!booking) return
    if (booking.status !== 'APPROVED') {
      show('Only APPROVED bookings can be checked in.', 'err')
      return
    }
    if (booking.checkedIn) {
      show('This pass is already checked in.', 'warn')
      return
    }
    if (busyRef.current) return

    busyRef.current = true
    setCheckingIn(true)
    try {
      const res = await fetch('/api/scan/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: booking.id, manual: true }),
      })
      const text = await res.text()
      let j: Record<string, unknown>
      try {
        j = JSON.parse(text)
      } catch {
        show('Session expired. Reload and login again.', 'err')
        return
      }

      const b = (j.booking as ScanBooking) || null
      if (b) setBooking(b)

      if (j.ok && !j.alreadyCheckedIn) {
        show('✅ Checked in successfully.', 'ok')
        vibrate(80)
      } else if (j.ok && j.alreadyCheckedIn) {
        show('Already checked in.', 'warn')
        vibrate([60, 40, 60])
      } else {
        show(String(j.error || 'Check-in failed.'), 'err')
        vibrate([120, 60, 120])
      }
    } catch {
      show('Network error while checking in.', 'err')
    } finally {
      setCheckingIn(false)
      busyRef.current = false
    }
  }

  async function startCamera() {
    setCameraError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCameraOn(true)

      const AnyWindow = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>
        }
      }

      if (AnyWindow.BarcodeDetector && videoRef.current) {
        const detector = new AnyWindow.BarcodeDetector({ formats: ['qr_code'] })
        const tick = async () => {
          if (!videoRef.current || !streamRef.current) return
          if (!busyRef.current) {
            try {
              const codes = await detector.detect(videoRef.current)
              if (codes && codes.length > 0 && codes[0].rawValue) {
                void processQrToken(codes[0].rawValue)
              }
            } catch {
              // ignore single-frame errors
            }
          }
          scanTimerRef.current = window.setTimeout(tick, 100)
        }
        tick()
      } else {
        show(
          'Live camera detect not supported here. Enter booking ID/phone manually.',
          'warn'
        )
      }
    } catch {
      setCameraError('Camera permission denied or unavailable.')
    }
  }

  function stopCamera() {
    if (scanTimerRef.current) {
      window.clearTimeout(scanTimerRef.current)
      scanTimerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraOn(false)
  }

  useEffect(() => {
    return () => stopCamera()
  }, [])

  const bannerBg: Record<typeof kind, string> = {
    info: 'rgba(255,246,227,0.12)',
    ok: 'rgba(34,197,94,0.18)',
    warn: 'rgba(234,179,8,0.2)',
    err: 'rgba(200,16,46,0.25)',
  }
  const bannerColor: Record<typeof kind, string> = {
    info: '#FFF6E3',
    ok: '#86efac',
    warn: '#fde047',
    err: '#fca5a5',
  }

  return (
    <div
      style={{
        maxWidth: '560px',
        margin: '0 auto',
        padding: '16px 16px calc(96px + env(safe-area-inset-bottom, 0px))',
        color: '#FFF6E3',
      }}
    >
      <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 12px' }}>
        Scan Pass
      </h1>

      <div
        style={{
          width: '100%',
          maxWidth: '320px',
          aspectRatio: '1 / 1',
          maxHeight: '48dvh',
          margin: '0 auto 14px',
          borderRadius: '16px',
          overflow: 'hidden',
          background: '#000',
          border: '1px solid rgba(212,175,55,0.45)',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: cameraOn ? 'block' : 'none',
          }}
        />
        {!cameraOn && (
          <div style={{ textAlign: 'center', padding: '16px', fontSize: '13px', color: '#9ca3af' }}>
            Camera is off
          </div>
        )}
        {cameraOn && (
          <div
            style={{
              position: 'absolute',
              inset: '16px',
              border: '2px solid rgba(212,175,55,0.75)',
              borderRadius: '12px',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>

      <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
        {!cameraOn ? (
          <button
            type="button"
            onClick={startCamera}
            style={{
              flex: 1,
              padding: '12px',
              borderRadius: '12px',
              border: '1px solid #D4AF37',
              background: '#D4AF37',
              color: '#07130D',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Open Camera
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            style={{
              flex: 1,
              padding: '12px',
              borderRadius: '12px',
              border: '1px solid rgba(255,246,227,0.3)',
              background: 'transparent',
              color: '#FFF6E3',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Stop Camera
          </button>
        )}
      </div>

      {cameraError && (
        <div style={{ color: '#fca5a5', fontSize: '13px', marginBottom: '10px' }}>
          {cameraError}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Booking ID or phone number"
          style={{
            flex: 1,
            padding: '11px 12px',
            borderRadius: '10px',
            border: '1px solid rgba(255,246,227,0.22)',
            background: 'rgba(255,246,227,0.06)',
            color: '#FFF6E3',
            fontSize: '14px',
            outline: 'none',
          }}
        />
        <button
          type="button"
          onClick={() => lookup(query)}
          disabled={loading}
          style={{
            padding: '11px 16px',
            borderRadius: '10px',
            border: '1px solid rgba(212,175,55,0.5)',
            background: 'rgba(212,175,55,0.16)',
            color: '#D4AF37',
            fontWeight: 700,
            cursor: loading ? 'wait' : 'pointer',
          }}
        >
          {loading ? '…' : 'Lookup'}
        </button>
      </div>

      {message && (
        <div
          style={{
            padding: '11px 14px',
            borderRadius: '12px',
            background: bannerBg[kind],
            color: bannerColor[kind],
            fontSize: '13px',
            fontWeight: 600,
            marginBottom: '12px',
          }}
        >
          {message}
        </div>
      )}

      {booking && (
        <div
          style={{
            border: '1px solid rgba(255,246,227,0.16)',
            borderRadius: '16px',
            padding: '16px',
            background: 'rgba(255,246,227,0.04)',
          }}
        >
          <div style={{ fontSize: '18px', fontWeight: 800, marginBottom: '4px' }}>
            {booking.name}
          </div>
          <div style={{ fontSize: '13px', color: '#9ca3af', marginBottom: '10px' }}>
            {booking.id} • {booking.phone}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '8px',
              fontSize: '13px',
              marginBottom: '14px',
            }}
          >
            <div>
              <div style={{ color: '#9ca3af', fontSize: '11px' }}>TIER</div>
              <div style={{ fontWeight: 700 }}>{booking.passTier}</div>
            </div>
            <div>
              <div style={{ color: '#9ca3af', fontSize: '11px' }}>QTY</div>
              <div style={{ fontWeight: 700 }}>{booking.quantity}</div>
            </div>
            <div>
              <div style={{ color: '#9ca3af', fontSize: '11px' }}>STATUS</div>
              <div style={{ fontWeight: 700 }}>{booking.status}</div>
            </div>
            <div>
              <div style={{ color: '#9ca3af', fontSize: '11px' }}>CHECK-IN</div>
              <div style={{ fontWeight: 700 }}>
                {booking.checkedIn
                  ? booking.checkedInAt
                    ? new Date(booking.checkedInAt).toLocaleTimeString()
                    : 'Yes'
                  : 'Not yet'}
              </div>
            </div>
          </div>

          {booking.status === 'APPROVED' && !booking.checkedIn && (
            <button
              type="button"
              onClick={handleManualCheckIn}
              disabled={checkingIn}
              style={{
                width: '100%',
                padding: '14px',
                borderRadius: '12px',
                border: 'none',
                background: '#22c55e',
                color: '#052e16',
                fontSize: '16px',
                fontWeight: 800,
                cursor: checkingIn ? 'wait' : 'pointer',
                opacity: checkingIn ? 0.7 : 1,
              }}
            >
              {checkingIn ? 'Checking in…' : 'Check In'}
            </button>
          )}

          {booking.checkedIn && (
            <div
              style={{
                padding: '12px',
                borderRadius: '12px',
                background: 'rgba(234,179,8,0.16)',
                color: '#fde047',
                fontWeight: 700,
                textAlign: 'center',
                fontSize: '14px',
              }}
            >
              Already checked in
            </div>
          )}
        </div>
      )}
    </div>
  )
}
