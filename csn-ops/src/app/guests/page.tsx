import GuestsClient from './guests-client'

export const metadata = { title: 'Guests — CSN Ops' }

export default function GuestsPage() {
  return (
    <main className="shell">
      <GuestsClient />
    </main>
  )
}
