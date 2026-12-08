// Contact and Account fields (Customers › Manage account / contact fields), and each record's values.
// Workspace-wide, unlike conversation custom fields, which belong to one inbox.
import { ACCOUNTS, CONTACTS } from '../Nps/data'
import type { Account, Contact } from '../Nps/data'

export type CustomerFieldType = 'Text' | 'URL' | 'Number' | 'Date' | 'Dropdown' | 'Yes or No'
export type CustomerField = {
  id: string
  label: string
  type: CustomerFieldType
  description?: string
  /** Built-in: always shown in conversations, can't be turned off. */
  system?: boolean
  /** "Show in conversations": the field shows in the conversation's right panel. */
  show: boolean
  options?: string[]
}

export const ACCOUNT_FIELDS: CustomerField[] = [
  { id: 'name', label: 'Account name', type: 'Text', system: true, show: true },
  { id: 'domain', label: 'Domain', type: 'URL', system: true, show: true },
  { id: 'plan', label: 'Plan', type: 'Dropdown', description: 'Current subscription plan', show: true, options: ['Starter', 'Growth', 'Pro', 'Enterprise'] },
  { id: 'owner', label: 'Account owner', type: 'Dropdown', description: 'Who owns the relationship', show: true, options: ['Meera Iyer', 'Dan Brooks'] },
  { id: 'mrr', label: 'MRR', type: 'Number', description: 'Monthly recurring revenue, in USD', show: true },
  { id: 'seats', label: 'Seats', type: 'Number', description: 'Licensed users on the account', show: true },
  { id: 'renewal', label: 'Renewal date', type: 'Date', show: true },
  { id: 'industry', label: 'Industry', type: 'Dropdown', show: true, options: ['Manufacturing', 'Food & beverage', 'Healthcare', 'Logistics', 'Retail'] },
  { id: 'country', label: 'Country', type: 'Dropdown', show: false, options: ['USA', 'UK', 'Germany', 'India', 'Australia', 'Canada'] },
  { id: 'strategic', label: 'Strategic account', type: 'Yes or No', description: 'Gets priority support', show: true },
  { id: 'csRep', label: 'CS rep', type: 'Dropdown', show: false, options: ['Meera Iyer', 'Dan Brooks'] },
]

export const CONTACT_FIELDS: CustomerField[] = [
  { id: 'name', label: 'Name', type: 'Text', system: true, show: true },
  { id: 'email', label: 'Email', type: 'Text', system: true, show: true },
  { id: 'phone', label: 'Phone number', type: 'Text', system: true, show: true },
  { id: 'account', label: 'Account', type: 'Dropdown', system: true, show: true },
  { id: 'role', label: 'Role', type: 'Dropdown', description: 'Their part in buying and using the product', show: true, options: ['Decision maker', 'Admin', 'End user', 'Billing contact'] },
  { id: 'department', label: 'Department', type: 'Dropdown', show: true, options: ['Operations', 'IT', 'Finance', 'Quality', 'Management'] },
  { id: 'vip', label: 'VIP', type: 'Yes or No', description: 'Key person at the account', show: true },
  { id: 'language', label: 'Preferred language', type: 'Dropdown', show: true, options: ['English', 'German', 'Spanish', 'Hindi'] },
  { id: 'country', label: 'Country', type: 'Dropdown', show: false, options: ['USA', 'UK', 'Germany', 'India', 'Australia', 'Canada'] },
  { id: 'customerSince', label: 'Customer since', type: 'Date', show: true },
  { id: 'linkedin', label: 'LinkedIn', type: 'URL', show: false },
]

// ---------- Edits that outlive the tab ----------
// Values chat flows save into contacts are kept in localStorage, so the chat widget (Flows › Test flow opens it in a
// new tab) and Customers see the same records.
const STORE = 'hot-customer-edits'
type Edits = { contacts: Record<string, Record<string, string>> }
const readEdits = (): Edits => {
  try { return { contacts: {}, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') } } catch { return { contacts: {} } }
}
const writeEdits = (e: Edits) => { try { localStorage.setItem(STORE, JSON.stringify(e)) } catch { /* storage full: the edit lasts until reload */ } }
/** The contact whose email matches (the pre-chat form's email), if Customers has one. */
export const contactByEmail = (email?: string) => {
  const e = email?.trim().toLowerCase()
  return e ? CONTACTS.find((c) => c.email.toLowerCase() === e) : undefined
}

// Customers shows dates as DD-MM-YYYY and money as "$1,100"; flows compare YYYY-MM-DD dates and plain numbers.
const toFlowValue = (type: CustomerFieldType, v: string) => {
  if (type === 'Date') { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v); return m ? `${m[3]}-${m[2]}-${m[1]}` : v }
  if (type === 'Number') return v.replace(/[^\d.-]/g, '')
  return v
}
const fromFlowValue = (type: CustomerFieldType, v: string) => {
  if (type === 'Date') { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); return m ? `${m[3]}-${m[2]}-${m[1]}` : v }
  return v
}

/** What Hiver knows about this contact and their account, keyed as flows read them: "contact.role", "account.plan". */
export function customerValues(c: Contact): Record<string, string> {
  const out: Record<string, string> = {}
  const account = c.accountId ? ACCOUNTS.find((a) => a.id === c.accountId) : undefined
  const cv = contactValues(c, account?.name)
  for (const f of CONTACT_FIELDS) if (!f.system && cv[f.id]?.trim()) out[`contact.${f.id}`] = toFlowValue(f.type, cv[f.id]!)
  if (account) {
    const av = accountValues(account)
    for (const f of ACCOUNT_FIELDS) if (!f.system && av[f.id]?.trim()) out[`account.${f.id}`] = toFlowValue(f.type, av[f.id]!)
  }
  return out
}

/**
 * A chat flow saves an answer into a contact field (never a built-in one). Dropdowns and Yes or No only take one
 * of their options. Returns the value as stored, or undefined when nothing was saved.
 */
export function saveContactValue(contactId: string, fieldId: string, value: string): string | undefined {
  const f = CONTACT_FIELDS.find((x) => x.id === fieldId)
  if (!f || f.system) return undefined
  let v = value.trim()
  if (!v) return undefined
  if (f.options || f.type === 'Yes or No') {
    const opt = (f.type === 'Yes or No' ? ['Yes', 'No'] : f.options!).find((o) => o.toLowerCase() === v.toLowerCase())
    if (!opt) return undefined
    v = opt
  }
  const e = readEdits()
  e.contacts[contactId] = { ...e.contacts[contactId], [fieldId]: fromFlowValue(f.type, v) }
  writeEdits(e)
  return toFlowValue(f.type, fromFlowValue(f.type, v))
}

/** Values of the account fields that aren't on the Account record itself. */
const ACCOUNT_EXTRA: Record<string, Record<string, string>> = {
  rivermill: { plan: 'Growth', seats: '25', industry: 'Manufacturing', strategic: 'No' },
  northgate: { plan: 'Pro', seats: '60', industry: 'Food & beverage', strategic: 'Yes' },
  bluefin: { plan: 'Starter', seats: '12', industry: 'Manufacturing', strategic: 'No' },
  corvex: { plan: 'Pro', seats: '40', industry: 'Manufacturing', strategic: 'Yes' },
  alder: { plan: 'Starter', seats: '8', industry: 'Manufacturing', strategic: 'No' },
  lumen: { plan: 'Enterprise', seats: '120', industry: 'Healthcare', strategic: 'Yes' },
  brightway: { plan: 'Pro', seats: '55', industry: 'Logistics', strategic: 'No' },
  orbit: { plan: 'Growth', seats: '18', industry: 'Retail', strategic: 'No' },
}

const CONTACT_EXTRA: Record<string, Record<string, string>> = {
  priya: { role: 'Decision maker', department: 'Operations', vip: 'Yes', language: 'English', customerSince: '12-02-2024' },
  tom: { role: 'End user', department: 'Operations', vip: 'No', language: 'English', customerSince: '03-06-2024' },
  ana: { role: 'Admin', department: 'IT', vip: 'No', language: 'Spanish', customerSince: '19-09-2024' },
  sam: { role: 'Decision maker', department: 'Management', vip: 'Yes', language: 'English', customerSince: '08-01-2023' },
  lena: { role: 'Admin', department: 'IT', vip: 'No', language: 'German', customerSince: '22-03-2023' },
  raj: { role: 'End user', department: 'Quality', vip: 'No', language: 'English', customerSince: '14-07-2023' },
  mia: { role: 'Billing contact', department: 'Finance', vip: 'No', language: 'English', customerSince: '30-10-2023' },
  owen: { role: 'Decision maker', department: 'Operations', vip: 'Yes', language: 'English', customerSince: '05-05-2025' },
  zara: { role: 'End user', department: 'Quality', vip: 'No', language: 'English', customerSince: '11-05-2025' },
  ivan: { role: 'Admin', department: 'IT', vip: 'No', language: 'German', customerSince: '17-11-2023' },
  hannah: { role: 'End user', department: 'Operations', vip: 'No', language: 'German', customerSince: '02-02-2024' },
  leo: { role: 'Decision maker', department: 'Management', vip: 'Yes', language: 'English', customerSince: '25-08-2023' },
  kim: { role: 'Billing contact', department: 'Finance', vip: 'No', language: 'English', customerSince: '09-04-2024' },
  nora: { role: 'Decision maker', department: 'Management', vip: 'Yes', language: 'Hindi', customerSince: '28-01-2025' },
  grace: { role: 'Decision maker', department: 'Management', vip: 'Yes', language: 'English', customerSince: '15-03-2024' },
  david: { role: 'Admin', department: 'IT', vip: 'No', language: 'English', customerSince: '15-03-2024' },
  olivia: { role: 'Decision maker', department: 'Operations', vip: 'Yes', language: 'English', customerSince: '01-08-2024' },
  marcus: { role: 'End user', department: 'Operations', vip: 'No', language: 'English', customerSince: '20-08-2024' },
  sofia: { role: 'Admin', department: 'IT', vip: 'No', language: 'English', customerSince: '20-01-2025' },
  chris: { role: 'End user', vip: 'No', language: 'English' },
  eli: { role: 'End user', vip: 'No', language: 'English' },
}

export const accountValues = (a: Account): Record<string, string | undefined> => ({
  name: a.name, domain: a.domain, owner: a.owner, csRep: a.csRep, renewal: a.closeDate, country: a.country, mrr: a.mrr, ...ACCOUNT_EXTRA[a.id],
})
export const contactValues = (c: Contact, accountName?: string): Record<string, string | undefined> => ({
  name: c.name, email: c.email, phone: c.phone, account: accountName, country: c.country, ...CONTACT_EXTRA[c.id],
  // What chat flows saved into this contact.
  ...readEdits().contacts[c.id],
})
