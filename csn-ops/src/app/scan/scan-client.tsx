'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import type { BookingView } from '@/lib/types'
import { inr, istDateTime } from '@/lib/format'

type ScanResult = 'VALID' | 'ALREADY' | 'NOT_APPROVED' | 'INVALID' | 'NOT_FOUND'

interface ScanOutcome {
  result: ScanResult
  message: string
  booking?: BookingView
}

export default function ScanClient() {
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manual, setManual] = useState('')
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null)
  const [notice, setNotice] = useState('')

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const pausedRef = useRef(false)
  const busyRef = useRef(false)

  const setBusyBoth = (v: boolean) => {
    busyRef.current = v
    setBusy(v)
  }

  const verify = useCallback(async (payload: { qr?: string; manual?: string }) => {
    setBusyBoth(true)
    setNotice('')
    try {
      const res = await fetch('/api/scan/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        setOutcome({
          result: 'INVALID',
          message:
            data?.error === 'UNAUTHORIZED'
              ? 'Session expired — reload the page and log in again.'
              : data?.message || data?.error || 'Verification failed.',
        })
        return
      }
      setOutcome({
        result: data.result,
        message: data.message,
        booking: data.booking,
      })
    } catch {
      setOutcome({ result: 'INVALID', message: 'Network error — could not verify.' })
    } finally {
      setBusyBoth(false)
    }
  }, [])

  // ─── Camera loop ────────────────────────────────────────────────────────────
  const tick = useCallback(() => {
    rafRef.current = requestAnimationFrame(tick)
    const video = videoRef.current
    if (!video || video.readyState < 2) return
    if (pausedRef.current || busyRef.current) return

    let canvas = canvasRef.current
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvasRef.current = canvas
    }
    const maxW = 640
    const scale = Math.min(1, maxW / (video.videoWidth || maxW))
    const w = Math.round((video.videoWidth || maxW) * scale)
    const h = Math.round((video.videoHeight || 480) * scale)
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    ctx.drawImage(video, 0, 0, w, h)
    let imageData: ImageData
    try {
      imageData = ctx.getImageData(0, 0, w, h)
    } catch {
      return
    }
    const code = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' })
    if (!code?.data) return

    const now = Date.now()
    const last = lastScanRef.current
    if (last.code === code.data && now - last.at < 5000) return
    lastScanRef.current = { code: code.data, at: now }
    pausedRef.current = true // hold while the result is displayed
    void verify({ qr: code.data })
  }, [verify])

  const stopCamera = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
  }, [])

  const startCamera = useCallback(async () => {
    setCameraError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })
      streamRef.current = stream
      const video = videoRef.current
      if (video) {
        video.srcObject = stream
        await video.play().catch(() => {})
      }
      setCameraOn(true)
      pausedRef.current = false
      if (rafRef.current == null) rafRef.current = requestAnimationFrame(tick)
    } catch {
      setCameraError(
        'Camera unavailable — allow camera permission, or use manual lookup below.'
      )
    }
  }, [tick])

  // release the camera when leaving the page
  useEffect(() => () => stopCamera(), [stopCamera])

  async function submitManual(e: React.FormEvent) {
    e.preventDefault()
    const v = manual.trim()
    if (!v || busyRef.current) return
    pausedRef.current = true
    await verify({ manual: v })
    setManual('')
  }

  async function undo() {
    if (!outcome?.booking || busyRef.current) return
    setBusyBoth(true)
    try {
      const res = await fetch('/api/scan/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: outcome.booking.id }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        setOutcome(null)
        setNotice('Check-in undone — ready for the next scan.')
        pausedRef.current = false
        lastScanRef.current = { code: '', at: 0 }
      } else {
        setNotice(data?.message || data?.error || 'Could not undo the check-in.')
      }
    } catch {
      setNotice('Network error — could not undo.')
    } finally {
      setBusyBoth(false)
    }
  }

  function scanNext() {
    setOutcome(null)
    setNotice('')
    pausedRef.current = false
    lastScanRef.current = { code: '', at: 0 }
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Scan</h1>
        <span className="muted">Gate check-in — camera QR or manual lookup</span>
        <div className="spacer" />
        {cameraOn ? (
          <button className="btn btn-sm" onClick={stopCamera}>
            Stop Camera
          </button>
        ) : (
          <button className="btn btn-gold btn-sm" onClick={startCamera}>
            Start Camera
          </button>
        )}
      </div>

      <div className="scan-grid">
        <div className="card">
          <div className="muted" style={{ marginBottom: 10 }}>
            Point the camera at the QR on the guest&apos;s pass.
          </div>
          <div className="cam-box">
            <video ref={videoRef} playsInline muted />
            {!cameraOn && (
              <div className="cam-placeholder">
                Camera is off. Tap &quot;Start Camera&quot; above — the rear camera is
                used on phones.
              </div>
            )}
          </div>
          {cameraError && (
            <div className="banner banner-error" style={{ marginTop: 10 }}>
              {cameraError}
            </div>
          )}
        </div>

        <div className="card">
          <div className="muted" style={{ marginBottom: 10 }}>
            Manual lookup — booking ID or phone number.
          </div>
          <form onSubmit={submitManual} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="csn-xxxxxxxxxx or 9876543210"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
            />
            <button className="btn btn-gold" disabled={busy || !manual.trim()}>
              Check
            </button>
          </form>
          <div className="muted" style={{ fontSize: 12, marginTop: 12 }}>
            Phone lookup uses the newest booking with that number. Manual entries skip
            the QR signature check — the booking must still be APPROVED to check in.
          </div>
        </div>
      </div>

      {notice && (
        <div className="banner banner-ok" style={{ marginTop: 14, marginBottom: 0 }}>
          {notice}
        </div>
      )}

      {outcome && (
        <div className={`result-banner result-${outcome.result}`}>
          <div className="result-title">
            {outcome.result === 'VALID' && 'VALID — CHECKED IN'}
            {outcome.result === 'ALREADY' && 'ALREADY CHECKED IN'}
            {outcome.result === 'NOT_APPROVED' && 'NOT APPROVED'}
            {outcome.result === 'INVALID' && 'INVALID PASS'}
            {outcome.result === 'NOT_FOUND' && 'NOT FOUND'}
          </div>
          <div style={{ fontSize: 13.5 }}>{outcome.message}</div>
          {outcome.booking && (
            <div style={{ marginTop: 10 }}>
              <div className="kv">
                <span className="k">Guest</span>
                <b>{outcome.booking.name}</b>
              </div>
              <div className="kv">
                <span className="k">Pass</span>
                {outcome.booking.passTier} × {outcome.booking.quantity}
              </div>
              <div className="kv">
                <span className="k">Phone</span>
                <span className="mono">{outcome.booking.phone}</span>
              </div>
              <div className="kv">
                <span className="k">Amount</span>
                {inr(outcome.booking.expectedAmount)}
              </div>
              <div className="kv">
                <span className="k">Event</span>
                {outcome.booking.eventTitle || '—'}
              </div>
              <div className="kv">
                <span className="k">Booking</span>
                <span className="mono">{outcome.booking.id}</span>
              </div>
              {outcome.booking.checkedInAt && (
                <div className="kv">
                  <span className="k">Checked in</span>
                  {istDateTime(outcome.booking.checkedInAt)}
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {outcome.booking &&
              (outcome.result === 'VALID' || outcome.result === 'ALREADY') && (
                <button className="btn btn-danger btn-sm" onClick={undo} disabled={busy}>
                  Undo Check-in
                </button>
              )}
            <button className="btn btn-sm" onClick={scanNext}>
              Scan Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
