/** Client-safe formatting helpers (IST / en-IN). */

export const PASS_MESSAGE = "Hi, here's your event pass. Show this at the gate."

export function inr(n: number): string {
  return '₹' + Number(n || 0).toLocaleString('en-IN')
}

/** "25 Dec, 7:00 pm" style IST timestamp; em-dash for null/invalid. */
export function istDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

/** YYYY-MM-DD date of an ISO timestamp in IST (for the date filter). */
export function istDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

/** wa.me deep link with the phone normalized to 91XXXXXXXXXX. */
export function waLink(phone: string, text: string): string {
  const digits = (phone || '').replace(/\D/g, '')
  const withCc = digits.length === 10 ? '91' + digits : digits
  return `https://wa.me/${withCc}?text=${encodeURIComponent(text)}`
}
