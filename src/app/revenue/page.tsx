import RevenueClient from './revenue-client'

export const metadata = { title: 'Revenue — CSN Ops' }

export default function RevenuePage() {
  return (
    <main className="shell">
      <RevenueClient />
    </main>
  )
}
