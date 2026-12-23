import 'server-only'
import { listPaidOrders } from './ghl'

// "Paid student" = has a paid ticket order in GHL (or ticket upgrade), or carries a
// purchase tag your GHL workflows add after payment.
const PAID_TAGS = ['cm1d-paid', 'ws-purchased']
const isTicket = (s: string) => /CM1D|Claude 1 Day|Ticket Upgrade/i.test(s)

export async function paidContactIds(): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const o of await listPaidOrders()) if (o.contactId && isTicket(o.source)) ids.add(o.contactId)
  return ids
}
export const hasPaidTag = (tags: string[]) => tags.some(t => PAID_TAGS.includes(t))
