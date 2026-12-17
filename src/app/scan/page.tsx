import ScanClient from './scan-client'

export const metadata = { title: 'Scan — CSN Ops' }

export default function ScanPage() {
  return (
    <main className="shell">
      <ScanClient />
    </main>
  )
}
