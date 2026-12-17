import type { Metadata, Viewport } from 'next'
import './globals.css'
import Nav from '../components/nav'

export const metadata: Metadata = {
  title: 'CSN Ops',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          background: '#07130D',
          color: '#FFF6E3',
          paddingBottom: '84px', // keeps content above the fixed bottom bar
        }}
      >
        {children}
        <Nav />
      </body>
    </html>
  )
}
