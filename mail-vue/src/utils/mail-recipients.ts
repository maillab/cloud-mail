import { emailConst } from '@entity-const'
import type {EmailRow, Recipient} from '@/types/email'

// Sent messages may have only a comma-separated toEmail in older records.
export function recipients({recipient, toEmail}: Pick<EmailRow, "recipient" | "toEmail">): Recipient[] {
  let entries: unknown = recipient
  if (typeof entries === 'string' && entries) {
    try {
      entries = JSON.parse(entries)
    } catch {
      entries = null
    }
  }
  if (Array.isArray(entries)) {
    const valid = entries.filter(item => typeof item?.address === 'string' && item.address.trim())
    if (valid.length) return valid
  }
  return (toEmail || '').split(',').map(value => value.trim()).filter(Boolean).map(address => ({address}))
}

export function recipientNames(email: EmailRow) {
  return recipients(email).map(({name, address}) => name?.trim() || address.trim().split('@')[0]).join(', ')
}

export function replyAddresses(email: EmailRow) {
  if (email.type !== emailConst.type.SEND) return email.sendEmail ? [email.sendEmail] : []
  return [...new Set(recipients(email).map(item => item.address.trim()))]
}
