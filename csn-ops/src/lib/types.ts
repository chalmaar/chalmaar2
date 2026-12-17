/** Shared view types for the client pages (no server imports). */

export type BookingStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface BookingView {
  id: string
  eventTitle: string
  name: string
  phone: string
  passTier: string
  quantity: number
  expectedAmount: number
  utr: string
  status: BookingStatus
  passIssuedAt: string | null
  checkedIn: boolean
  checkedInAt: string | null
  createdAt: string
}

export interface RevenueTier {
  tier: string
  approvedCount: number
  approvedAmount: number
  pendingCount: number
  pendingAmount: number
}

export interface RevenueData {
  eventTitle: string | null
  eventDate: string | null
  totals: {
    expected: number
    confirmed: number
    pending: number
    approvedCount: number
    pendingCount: number
    checkedInCount: number
    rejectedCount: number
  }
  tiers: RevenueTier[]
}
