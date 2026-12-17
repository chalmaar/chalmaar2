'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/bookings', label: 'Bookings' },
  { href: '/guests', label: 'Guests' },
  { href: '/scan', label: 'Scan' },
  { href: '/revenue', label: 'Revenue' },
]

export default function Nav() {
  const pathname = usePathname()

  if (pathname === '/') return null

  async function handleLogout() {
    try {
      const r = await fetch('/api/logout', { method: 'POST' })
      if (!r.ok) {
        await fetch('/api/admin/logout', { method: 'POST' })
      }
    } catch {
      // ignore and redirect anyway
    }
    window.location.href = '/'
  }

  return (
    <nav
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'stretch',
        gap: '6px',
        padding: '8px 10px calc(8px + env(safe-area-inset-bottom, 0px))',
        background: '#07130D',
        borderTop: '1px solid #1F3B2C',
        boxShadow: '0 -8px 24px rgba(0,0,0,0.45)',
      }}
    >
      {LINKS.map((l) => {
        const active = pathname === l.href || pathname.startsWith(l.href + '/')
        return (
          <Link
            key={l.href}
            href={l.href}
            style={{
              flex: 1,
              minWidth: 0,
              textAlign: 'center',
              padding: '11px 6px',
              borderRadius: '10px',
              textDecoration: 'none',
              fontSize: '13px',
              fontWeight: 700,
              lineHeight: 1.2,
              color: active ? '#D4AF37' : '#FFF6E3',
              background: active ? 'rgba(212,175,55,0.16)' : 'rgba(255,246,227,0.06)',
              border: active ? '1px solid rgba(212,175,55,0.45)' : '1px solid transparent',
            }}
          >
            {l.label}
          </Link>
        )
      })}

      <button
        type="button"
        onClick={handleLogout}
        style={{
          flex: 1,
          minWidth: 0,
          textAlign: 'center',
          padding: '11px 6px',
          borderRadius: '10px',
          fontSize: '13px',
          fontWeight: 700,
          lineHeight: 1.2,
          cursor: 'pointer',
          color: '#FFB3B3',
          background: 'rgba(200,16,46,0.22)',
          border: '1px solid rgba(200,16,46,0.55)',
        }}
      >
        Logout
      </button>
    </nav>
  )
}
