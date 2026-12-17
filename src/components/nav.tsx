'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'

const LINKS = [
  { href: '/bookings', label: 'Bookings' },
  { href: '/guests', label: 'Guests' },
  { href: '/scan', label: 'Scan' },
  { href: '/revenue', label: 'Revenue' },
]

export default function Nav() {
  const pathname = usePathname()
  const router = useRouter()

  // No nav on the login page.
  if (pathname === '/') return null

  async function logout() {
    try {
      await fetch('/api/logout', { method: 'POST' })
    } catch {
      // cookie clearing is best-effort; navigate regardless
    }
    router.replace('/')
  }

  return (
    <nav className="bottomnav" aria-label="Primary">
      {LINKS.map((l) => {
        const active = pathname === l.href || pathname.startsWith(l.href + '/')
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`bottomnav-link${active ? ' active' : ''}`}
          >
            {l.label}
          </Link>
        )
      })}

      <button
        type="button"
        onClick={logout}
        className="bottomnav-link bottomnav-logout"
      >
        Logout
      </button>
    </nav>
  )
}
