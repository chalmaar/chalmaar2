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
    <header className="topnav">
      <Link href="/bookings" className="brand">
        [ CSN SIGNATURE EVENTS ® ]
      </Link>
      <nav className="navlinks">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={'navlink' + (pathname.startsWith(l.href) ? ' active' : '')}
          >
            {l.label}
          </Link>
        ))}
      </nav>
      <button className="btn btn-ghost btn-sm" onClick={logout}>
        Logout
      </button>
    </header>
  )
}
