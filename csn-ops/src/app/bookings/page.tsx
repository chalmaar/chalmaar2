import BookingsClient from './bookings-client'

export const metadata = { title: 'Bookings — CSN Ops' }

export default function BookingsPage() {
  return (
    <main className="shell">
      <BookingsClient />
    </main>
  )
}
