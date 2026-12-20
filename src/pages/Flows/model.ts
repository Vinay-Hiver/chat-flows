// Chat Flows (Product Spec: Chat Flows in Omni, PRD-chat-flows.md).
// A flow is a tree: every step has outputs ("outs"), and each output points at one next step or at nothing yet.
// Steps without outputs (AI agent, Assign, End) are endings. A flow can only be saved when every output leads somewhere.
import { useSyncExternalStore } from 'react'
import type { IconName } from '../../icons/iconData'
import type { AvatarColor } from '../../components/Avatar/Avatar'
import { ACCOUNT_FIELDS, CONTACT_FIELDS } from '../Customers/customerFields'
import type { CustomerField } from '../Customers/customerFields'

// ---------- Custom fields of the Chat-Support inbox ----------

/** `url` and `yesno` exist only on Contact and Account fields. */
export type FieldType = 'dropdown' | 'text' | 'number' | 'date' | 'url' | 'yesno'
export type CustomField = {
  id: string; label: string; type: FieldType; options?: string[]; /** Where Omni keeps it. */ scope: 'Contact' | 'Chat'
  description?: string
  /** Show the description to agents as an info icon next to the field. */
  showInfo?: boolean
  /** Off: hidden from agents and from the flow builder's pickers, but kept. Default on. */
  enabled?: boolean
  /** Text fields only: guides AI-filled values. */
  aiPrompt?: string
  /** Set when the field is created from the side sheet. */
  availability?: { ticketsOnly: boolean; ticketForms: boolean; webForms: boolean }
  /** Made from a Buttons step's buttons: its options follow that step's labels. */
  sourceStep?: string
  /** A Contact or Account field from Customers. Conditions read both; steps may save only into Contact fields. */
  level?: 'contact' | 'account'
}

/** The custom fields saved on the Chat-Support inbox. Conditions read them; Buttons and Question steps can save answers into them. */
export const customFields: CustomField[] = [
  { id: 'customerType', label: 'Customer type', type: 'dropdown', options: ['Homeowner', 'Contractor', 'Business'], scope: 'Contact' },
  { id: 'plan', label: 'Plan', type: 'dropdown', options: ['Free', 'Starter', 'Pro', 'Enterprise'], scope: 'Contact' },
  { id: 'mrr', label: 'MRR (USD)', type: 'number', scope: 'Contact' },
  { id: 'accountNumber', label: 'Account number', type: 'text', scope: 'Chat' },
  { id: 'renewalDate', label: 'Contract renewal date', type: 'date', scope: 'Contact' },
  { id: 'topic', label: 'Topic', type: 'dropdown', options: ['Delivery', 'Returns'], scope: 'Chat' },
  { id: 'country', label: 'Country', type: 'dropdown', options: ['India', 'United States'], scope: 'Contact' },
  { id: 'reason', label: 'Reason for contact', type: 'dropdown', options: ['Billing', 'Refund', 'Existing project', 'New installation', 'Something else'], scope: 'Chat' },
]
/**
 * Contact and Account fields (Customers › Manage fields). Conditions can branch on them all. A step can save an answer into a
 * Contact field the admin picks (the builder warns on Yes or No fields like VIP); Account fields are never filled by flows.
 * By default a value the record already has is kept. Their ids are "contact.role", "account.plan" and so on.
 * New fields made on the fly are always conversation fields, never Contact or Account.
 * Built-in identity fields (name, email, phone, account, domain) aren't offered.
 */
const toFlowField = (level: 'contact' | 'account') => (f: CustomerField): CustomField => ({
  id: `${level}.${f.id}`, label: f.label, level, scope: 'Contact',
  type: f.type === 'Number' ? 'number' : f.type === 'Date' ? 'date' : f.type === 'Dropdown' ? 'dropdown' : f.type === 'Yes or No' ? 'yesno' : f.type === 'URL' ? 'url' : 'text',
  options: f.type === 'Yes or No' ? ['Yes', 'No'] : f.options,
})
export const customerFields: CustomField[] = [
  ...CONTACT_FIELDS.filter((f) => !f.system).map(toFlowField('contact')),
  ...ACCOUNT_FIELDS.filter((f) => !f.system).map(toFlowField('account')),
]
/** Customer fields a step may save into: Contact fields only (built-in ones aren't listed at all). Account fields stay read-only. */
export const flowWritable = (f?: CustomField) => f?.level === 'contact'
export const fieldById = (id?: string) => customFields.find((f) => f.id === id) ?? customerFields.find((f) => f.id === id)
/** Everything a condition can check, in one flat list sorted A to Z. Same names: the conversation field, then Contact, then Account. */
const LEVEL_ORDER = { none: 0, contact: 1, account: 2 }
export const conditionFields = () => [...customFields.filter((f) => f.enabled !== false), ...customerFields]
  .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }) || LEVEL_ORDER[a.level ?? 'none'] - LEVEL_ORDER[b.level ?? 'none'])
/** Another field a condition can check has the same name (say Country on the conversation, the contact and the account). */
export const hasNamesake = (f: CustomField) => conditionFields().some((o) => o.id !== f.id && o.label.trim().toLowerCase() === f.label.trim().toLowerCase())
/** A field's name, with "Account" or "Contact" in front only when another field shares its name: "Account Country". */
export const fieldLabel = (f: CustomField) => (f.level && hasNamesake(f) ? `${f.level === 'account' ? 'Account' : 'Contact'} ${f.label}` : f.label)
/** Fields that are switched on: the ones conditions and "save the answer" can pick. */
/** The button a Buttons step sends unmatched typed replies to, if it has one. */
export const catchAllOut = (s: Step) => s.outs.find((o) => o.id === s.data.catchAll && !o.fallback)
export const activeFields = () => customFields.filter((f) => f.enabled !== false)

// The list lives in this module and changes in place, so every import sees new fields. Pages re-render through useCustomFields().
let fieldsVersion = 0
const fieldListeners = new Set<() => void>()
const fieldsChanged = () => { fieldsVersion++; fieldListeners.forEach((l) => l()) }
export function addCustomField(f: Omit<CustomField, 'id'>): CustomField {
  const field: CustomField = { ...f, id: uid('cf'), enabled: true }
  // Newest first: a field added on the fly sits at the top of every list.
  customFields.unshift(field)
  fieldsChanged()
  return field
}
/** Keeps a dropdown made from a Buttons step in step with the buttons' labels. */
export function syncFieldOptions(id: string, options: string[]) {
  const f = customFields.find((x) => x.id === id)
  const next = [...new Set(options.map((o) => o.trim()).filter(Boolean))]
  if (!f || JSON.stringify(f.options) === JSON.stringify(next)) return
  f.options = next
  fieldsChanged()
}
/** Swaps in another tab's list of fields (the chat widget opened from Flows › Test flow). */
export function replaceCustomFields(list: CustomField[]) {
  customFields.splice(0, customFields.length, ...list)
  fieldsChanged()
}
export function setFieldEnabled(id: string, on: boolean) {
  const f = customFields.find((x) => x.id === id)
  if (f) { f.enabled = on; fieldsChanged() }
}
/** Re-renders the caller whenever a field is added or switched on/off. */
export function useCustomFields() {
  useSyncExternalStore((l) => { fieldListeners.add(l); return () => fieldListeners.delete(l) }, () => fieldsVersion)
  return customFields
}
export const fieldTypeLabel: Record<FieldType, string> = { dropdown: 'Dropdown', text: 'Text', number: 'Number', date: 'Date', url: 'URL', yesno: 'Yes or No' }
export const fieldTypeIcon: Record<FieldType, IconName> = { dropdown: 'dropdownrepresentation', text: 'text', number: 'hashnumber', date: 'calander', url: 'link', yesno: 'toggle' }

export type Operator = 'is' | 'isNot' | 'contains' | 'gt' | 'lt' | 'before' | 'after' | 'isSet' | 'isNotSet'
export const operatorLabel: Record<Operator, string> = {
  is: 'is', isNot: 'is not', contains: 'contains', gt: 'is greater than', lt: 'is less than', before: 'is before', after: 'is after', isSet: 'is known', isNotSet: 'is not known',
}
export const operatorsFor: Record<FieldType, Operator[]> = {
  dropdown: ['is', 'isNot', 'isSet', 'isNotSet'],
  text: ['is', 'isNot', 'contains', 'isSet', 'isNotSet'],
  number: ['gt', 'lt', 'is', 'isNot', 'isSet', 'isNotSet'],
  date: ['before', 'after', 'is', 'isSet', 'isNotSet'],
  url: ['is', 'isNot', 'contains', 'isSet', 'isNotSet'],
  yesno: ['is', 'isSet', 'isNotSet'],
}
export const needsValue = (op?: Operator) => op !== 'isSet' && op !== 'isNotSet'

// ---------- Agents of the Chat-Support inbox ----------

export type Agent = { id: string; name: string; initial: string; color: AvatarColor; online: boolean }
export const agents: Agent[] = [
  { id: 'priya', name: 'Priya Sharma', initial: 'P', color: 'red', online: true },
  { id: 'rahul', name: 'Rahul Mehta', initial: 'R', color: 'lightBlue', online: true },
  { id: 'ananya', name: 'Ananya Rao', initial: 'A', color: 'green', online: false },
  { id: 'karan', name: 'Karan Singh', initial: 'K', color: 'orange', online: true },
  { id: 'meera', name: 'Meera Iyer', initial: 'M', color: 'purple', online: true },
  { id: 'arjun', name: 'Arjun Nair', initial: 'A', color: 'yellow', online: false },
]
export const agentById = (id: string) => agents.find((a) => a.id === id)
export const firstName = (id: string) => agentById(id)?.name.split(' ')[0] ?? 'Removed agent'

// ---------- Steps ----------

export type StepType = 'start' | 'message' | 'buttons' | 'question' | 'condition' | 'aiAgent' | 'assign' | 'end'
export type RouteMode = 'one' | 'roundRobin' | 'unassigned'
/** The agents picked set the mode: one agent gets every chat, more than one share them round robin. */
export const routeFor = (ids: string[]): RouteMode => (ids.length === 1 ? 'one' : 'roundRobin')

export type Out = { id: string; label: string; to: string | null; /** The "Anything else" branch of a Buttons step. */ fallback?: boolean }

export type StepData = {
  text?: string
  /** Custom field the answer is saved to (Buttons, Question). */
  saveTo?: string
  /** Saving to a Contact or Account field: replace a value the record already has. Default off: only an empty field is filled. */
  overwrite?: boolean
  /** Question saving to a Contact or Account field: don't ask when the record already has a value. */
  skipIfKnown?: boolean
  /** Condition: the first rule lives here; any further rules are in `more`, combined by `match`. */
  field?: string
  op?: Operator
  value?: string
  more?: Rule[]
  /** Condition: "Else if" branches, checked in order after the If; each has its own output (before the last, Else). */
  elseIfs?: Branch[]
  /** "all": every rule must hold (AND). "any": one is enough (OR). Default "all". */
  match?: 'all' | 'any'
  /** Buttons: the button that also takes typed replies matching no button (none: show the buttons again, PRD §8). */
  catchAll?: string
  /** Buttons: whether the visitor may type instead of tapping (default yes, as in the PRD). Off: buttons only. */
  /** Assign, and the AI agent's handover. */
  mode?: RouteMode
  agents?: string[]
}

/** One check inside a Condition step. */
export type Rule = { id?: string; field?: string; op?: Operator; value?: string }
export const MAX_RULES = 5
/** Every rule of a Condition step, first one included. */
export const rulesOf = (d: StepData): Rule[] => [{ id: 'first', field: d.field, op: d.op, value: d.value }, ...(d.more ?? [])]
/** Writes a list of rules back: the first into field/op/value, the rest into `more`. */
export const fromRules = (rules: Rule[]): Partial<StepData> => {
  const [first, ...rest] = rules.length ? rules : [{}]
  return { field: first.field, op: first.op, value: first.value, more: rest }
}

/** A branch of a Condition: its rules, combined with AND (all) or OR (any). */
export type Branch = { id: string; rules: Rule[]; match?: 'all' | 'any' }
/** If, then each Else if, in order. The step's outputs line up with these, and the last output is Else. */
export const branchesOf = (d: StepData): Branch[] => [{ id: 'if', rules: rulesOf(d), match: d.match }, ...(d.elseIfs ?? [])]
/** "If", "Else if" or "Else" for a condition's n-th output. */
export const conditionOutName = (s: Step, n: number) => (n === 0 ? 'If' : n === s.outs.length - 1 ? 'Else' : 'Else if')

export type Step = { id: string; type: StepType; x: number; y: number; data: StepData; outs: Out[] }
export type Graph = { steps: Step[] }

export type StepMeta = { label: string; /** Title on the canvas card when it differs from the short name. */ cardLabel?: string; icon: IconName; /** Pastel family for its colour chip. */ tone: string; description: string; ending?: boolean; group: 'talk' | 'logic' | 'end' }
export const stepMeta: Record<StepType, StepMeta> = {
  start: { label: 'Start', icon: 'chatinbox', tone: 'primary', description: 'User opens chat', group: 'talk' },
  message: { label: 'Message', icon: 'messagebubble', tone: 'pastelLightBlue', description: 'Send a message, then carry on', group: 'talk' },
  buttons: { label: 'Buttons', icon: 'bullet', tone: 'pastelViolet', description: 'Offer 2 to 8 choices, each with its own branch', group: 'talk' },
  question: { label: 'Question', icon: 'helpcircle', tone: 'pastelPurple', description: 'Ask for a typed answer and save it', group: 'talk' },
  condition: { label: 'Condition', icon: 'arrowssplit', tone: 'pastelOrange', description: 'Branch on plan, MRR or another field', group: 'logic' },
  aiAgent: { label: 'AI agent', cardLabel: 'Assign to AI Agent', icon: 'aiagent', tone: 'pastelYellow', description: 'Let the AI agent answer, with the answers as context', ending: true, group: 'end' },
  assign: { label: 'Assign', cardLabel: 'Assign to Agent', icon: 'assigned', tone: 'pastelGreen', description: 'Send the chat to one agent or a round robin', ending: true, group: 'end' },
  end: { label: 'End chat', icon: 'tick', tone: 'pastelRed', description: 'Close the chat with an optional message', ending: true, group: 'end' },
}
export const isEnding = (t: StepType) => !!stepMeta[t].ending

let seq = 0
export const uid = (p = 's') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`

/** A new step of a type, with sensible starting content. */
/** A copy of a step with its settings and button labels, but none of its connections: every output starts open. */
export function copyStep(src: Step, x = src.x + 40, y = src.y + 40): Step {
  const ids = new Map(src.outs.map((o) => [o.id, uid('o')]))
  const data: StepData = JSON.parse(JSON.stringify(src.data))
  if (data.catchAll) data.catchAll = ids.get(data.catchAll)
  if (data.more) data.more = data.more.map((r) => ({ ...r, id: uid('r') }))
  return { id: uid(), type: src.type, x, y, data, outs: src.outs.map((o) => ({ ...o, id: ids.get(o.id)!, to: null })) }
}

/** A button's label, or its default "Button N" while it has none. */
export const buttonLabel = (s: Step, o: Out) => o.label.trim() || `Button ${s.outs.filter((x) => !x.fallback).indexOf(o) + 1}`

export function newStep(type: StepType, x = 0, y = 0): Step {
  const base = { id: uid(), type, x, y }
  switch (type) {
    case 'question': return { ...base, data: { text: '' }, outs: [{ id: uid('o'), label: 'After the answer', to: null }] }
    case 'message': return { ...base, data: { text: '' }, outs: [{ id: uid('o'), label: 'Next', to: null }] }
    case 'buttons': return { ...base, data: { text: 'What can we help you with?' }, outs: [{ id: uid('o'), label: 'Button 1', to: null }, { id: uid('o'), label: 'Button 2', to: null }] }
    case 'condition': return { ...base, data: { op: 'is' }, outs: [{ id: uid('o'), label: 'If', to: null }, { id: uid('o'), label: 'Else', to: null }] }
    case 'aiAgent': return { ...base, data: { mode: 'unassigned', agents: [] }, outs: [] }
    case 'assign': return { ...base, data: { mode: routeFor(agents.map((a) => a.id)), agents: agents.map((a) => a.id) }, outs: [] }
    case 'end': return { ...base, data: { text: 'Thanks for reaching out. We’ll get back to you by email.' }, outs: [] }
    default: return { ...base, data: {}, outs: [{ id: uid('o'), label: 'Next', to: null }] }
  }
}

// ---------- Graph helpers ----------

export const stepById = (g: Graph, id: string | null | undefined) => g.steps.find((s) => s.id === id)
export const parentOf = (g: Graph, id: string) => {
  for (const s of g.steps) for (const o of s.outs) if (o.to === id) return { step: s, out: o }
  return undefined
}
/** The ids of a step and everything after it. */
export function subtree(g: Graph, id: string, seen = new Set<string>()): string[] {
  const s = stepById(g, id)
  if (!s || seen.has(id)) return []
  seen.add(id)
  return [id, ...s.outs.flatMap((o) => (o.to ? subtree(g, o.to, seen) : []))]
}

// ---------- Free canvas: wiring steps by hand ----------
// On the free canvas a step can sit unconnected while you edit, and two branches may lead into the same step.
// Loops are never allowed, and Save stays blocked until every step is reachable from Start.

/** Every step reachable from Start. */
export function reachable(g: Graph): Set<string> {
  const start = g.steps.find((s) => s.type === 'start')
  return new Set(start ? subtree(g, start.id) : [])
}
/** Whether a link from `fromStep` into `target` would be allowed (no loop back, not into Start, not into itself). */
export function canConnect(g: Graph, fromStep: string, target: string) {
  const t = stepById(g, target)
  if (!t || t.type === 'start' || target === fromStep) return false
  return !subtree(g, target).includes(fromStep)
}
export const connect = (g: Graph, stepId: string, outId: string, target: string | null): Graph =>
  updateStep(g, stepId, (s) => ({ ...s, outs: s.outs.map((o) => (o.id === outId ? { ...o, to: target } : o)) }))
/** Removes just this step; links into it are cleared and what came after it stays on the canvas, unconnected. */
export const detachStep = (g: Graph, id: string): Graph =>
  ({ steps: g.steps.filter((x) => x.id !== id).map((x) => ({ ...x, outs: x.outs.map((o) => (o.to === id ? { ...o, to: null } : o)) })) })
export const hasIncoming = (g: Graph, id: string) => g.steps.some((s) => s.outs.some((o) => o.to === id))
export const updateStep = (g: Graph, id: string, fn: (s: Step) => Step): Graph => ({ steps: g.steps.map((s) => (s.id === id ? fn(s) : s)) })

/** Removes a step. A step with one output is spliced out (its parent now points at what came after it); otherwise its whole branch goes. */
export function removeStep(g: Graph, id: string): Graph {
  const s = stepById(g, id)
  if (!s || s.type === 'start') return g
  const parent = parentOf(g, id)
  if (s.outs.length === 1) {
    const next = s.outs[0].to
    return { steps: g.steps.filter((x) => x.id !== id).map((x) => ({ ...x, outs: x.outs.map((o) => (o.to === id ? { ...o, to: next } : o)) })) }
  }
  const gone = new Set(subtree(g, id))
  return {
    steps: g.steps.filter((x) => !gone.has(x.id)).map((x) => (parent && x.id === parent.step.id ? { ...x, outs: x.outs.map((o) => (o.to === id ? { ...o, to: null } : o)) } : x)),
  }
}
/** How many steps go if this one is removed (the step itself included). */
export const removalCount = (g: Graph, id: string) => {
  const s = stepById(g, id)
  if (!s) return 0
  return s.outs.length === 1 ? 1 : subtree(g, id).length
}

// Used by the free-canvas builder (/normal) only.
/** Minimum default spacing between two cards (6 dots on the 20px grid). */
export const MIN_CARD_GAP = 120
/** Lays the tree out left to right. `heights` are the measured heights of the cards. */
export const COL = 440 // card width (320) + 120px (6-dot) gap
const GAP = MIN_CARD_GAP
// ---------- Free canvas: the space a card takes up ----------

export type Box = { x1: number; y1: number; x2: number; y2: number }
/** Width the card takes on the free canvas, and how far an "Add next step" pill reaches past an open port. */
export const FREE_NODE_W = 320
export const GHOST_REACH = 80
/** A card's own box. */
export const cardBox = (s: Step, h: number): Box => ({ x1: s.x, y1: s.y, x2: s.x + FREE_NODE_W, y2: s.y + h })
/** A card's box, plus a box for the "Add next step" pill beside each port that leads nowhere. */
export function footprint(s: Step, h: number, ports: Record<string, number> = {}): Box[] {
  const boxes: Box[] = [cardBox(s, h)]
  for (const o of s.outs) {
    const oy = ports[o.id]
    if (!o.to && oy != null) boxes.push({ x1: s.x + FREE_NODE_W, y1: s.y + oy - 20, x2: s.x + FREE_NODE_W + GHOST_REACH, y2: s.y + oy + 20 })
  }
  return boxes
}
/** True when any of `a` comes within `gap` of any of `b`. */
export const collides = (a: Box[], b: Box[], gap = 20) =>
  a.some((p) => b.some((q) => p.x1 < q.x2 + gap && q.x1 < p.x2 + gap && p.y1 < q.y2 + gap && q.y1 < p.y2 + gap))

export function autoLayout(g: Graph, heights: Record<string, number>, ports: Record<string, Record<string, number>> = {}): Graph {
  const pos: Record<string, { x: number; y: number }> = {}
  const h = (id: string) => heights[id] ?? 120
  const span = (id: string): number => {
    const s = stepById(g, id)!
    const kids = s.outs.map((o) => o.to).filter(Boolean) as string[]
    const own = h(id) + GAP
    const empties = s.outs.filter((o) => !o.to).length
    const kidsSpan = kids.reduce((a, k) => a + span(k), 0) + (kids.length > 0 ? empties * 44 : 0)
    return Math.max(own, kidsSpan)
  }
  const place = (id: string, depth: number, top: number): number => {
    const s = stepById(g, id)!
    const total = span(id)
    if (s.outs.length === 1 && s.outs[0].to) {
      const childY = place(s.outs[0].to, depth + 1, top)
      const y0 = Math.min(childY, top + total - h(id) - GAP)
      pos[id] = { x: depth * COL, y: y0 }
      return y0
    }
    const y0 = s.outs.length === 0 ? top : top + total / 2 - h(id) / 2
    pos[id] = { x: depth * COL, y: y0 }
    let y = top
    for (const o of s.outs) {
      if (!o.to) { if (s.outs.some((x) => x.to)) y += 44; continue }
      place(o.to, depth + 1, y)
      y += span(o.to)
    }
    return y0
  }
  const start = g.steps.find((s) => s.type === 'start')
  if (!start) return g
  place(start.id, 0, 0)
  // Land on the free canvas's 20px dot grid, the same grid dragged cards snap to.
  const snap = (v: number) => Math.round(v / 20) * 20
  const laid = g.steps.map((s) => (pos[s.id] ? { ...s, x: snap(pos[s.id].x), y: snap(pos[s.id].y) } : { ...s }))
  // Keep at least MIN_CARD_GAP (6 dots) between cards and 20px clear around "Add next step" pills.
  const placed: { card: Box; all: Box[] }[] = []
  const order = [...laid].sort((a, b) => a.x - b.x || a.y - b.y)
  for (const s of order) {
    let guard = 0
    while (
      placed.some((p) => collides([cardBox(s, h(s.id))], [p.card], MIN_CARD_GAP) || collides(footprint(s, h(s.id), ports[s.id]), p.all))
      && guard++ < 400
    ) s.y += 20
    placed.push({ card: cardBox(s, h(s.id)), all: footprint(s, h(s.id), ports[s.id]) })
  }
  return { steps: laid }
}

/**
 * Returns the minimal `{ x, y }` pan needed to keep `box` clear of the canvas edges (and any side sheet on the right),
 * or `null` when the box is already comfortably inside the viewport.
 */
export function panToKeepInView(
  vw: number,
  vh: number,
  view: { x: number; y: number; k: number },
  box: Box,
  pad: { left?: number; right?: number; top?: number; bottom?: number } = {},
): { x: number; y: number } | null {
  if (vw <= 0 || vh <= 0) return null
  const padL = pad.left ?? 40
  const padR = pad.right ?? 48
  const padT = pad.top ?? 40
  const padB = pad.bottom ?? 40
  const left = box.x1 * view.k + view.x
  const right = box.x2 * view.k + view.x
  const top = box.y1 * view.k + view.y
  const bottom = box.y2 * view.k + view.y
  const bw = right - left
  const bh = bottom - top

  let dx = 0
  if (right > vw - padR) {
    dx = vw - padR - right
    if (bw <= vw - padL - padR && left + dx < padL) dx = padL - left
    else if (left + dx < padL) dx = padL - left
  } else if (left < padL && bw <= vw - padL - padR) {
    dx = padL - left
  }

  let dy = 0
  if (bottom > vh - padB) {
    dy = vh - padB - bottom
    if (bh <= vh - padT - padB && top + dy < padT) dy = padT - top
    else if (top + dy < padT) dy = padT - top
  } else if (top < padT && bh <= vh - padT - padB) {
    dy = padT - top
  }

  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null
  return { x: view.x + dx, y: view.y + dy }
}

// ---------- Validation ----------

export type Issue = { stepId: string; outId?: string; severity: 'error' | 'warning'; message: string }
export const stepTitle = (s: Step) => {
  if (s.type === 'start') return 'Start'
  const t = s.data.text?.trim()
  if ((s.type === 'message' || s.type === 'buttons' || s.type === 'question') && t) return t.length > 34 ? `${t.slice(0, 32)}…` : t
  if (s.type === 'condition' && s.data.field) return `If ${(() => { const f = fieldById(s.data.field); return f ? fieldLabel(f) : 'field' })()}`
  return stepMeta[s.type].label
}

export function validate(g: Graph): Issue[] {
  const issues: Issue[] = []
  const linked = reachable(g)
  for (const s of g.steps) {
    if (s.type !== 'start' && !linked.has(s.id)) issues.push({ stepId: s.id, severity: 'error', message: 'This step isn’t connected to the flow.' })
    for (const [n, o] of s.outs.entries()) {
      if (!o.to) {
        const what = s.type === 'buttons' ? (o.fallback ? 'The “Anything else” branch' : `The “${buttonLabel(s, o)}” button`) : s.type === 'condition' ? `The “${conditionOutName(s, n)}” branch` : s.type === 'start' ? 'The flow' : 'This step'
        issues.push({ stepId: s.id, outId: o.id, severity: 'error', message: `${what} leads nowhere. Add a next step or end the branch.` })
      }
    }
    const d = s.data
    // Account fields are read-only in flows.
    if (fieldById(d.saveTo)?.level === 'account') issues.push({ stepId: s.id, severity: 'error', message: 'Chat flows can’t save into Account fields. Pick another field for the answer.' })
    if ((s.type === 'message' || s.type === 'question') && !d.text?.trim()) issues.push({ stepId: s.id, severity: 'error', message: `${stepMeta[s.type].label} text is empty.` })
    if (s.type === 'buttons') {
      if (!d.text?.trim()) issues.push({ stepId: s.id, severity: 'error', message: 'The question above the buttons is empty.' })
      const opts = s.outs.filter((o) => !o.fallback)
      if (opts.some((o) => !o.label.trim())) issues.push({ stepId: s.id, severity: 'error', message: 'A button has no label.' })
      const labels = opts.map((o) => o.label.trim().toLowerCase()).filter(Boolean)
      if (new Set(labels).size !== labels.length) issues.push({ stepId: s.id, severity: 'error', message: 'Two buttons have the same label.' })
      const f = fieldById(d.saveTo)
      if (f?.type === 'dropdown' || f?.type === 'yesno') {
        const missing = opts.filter((o) => !f.options!.some((x) => x.toLowerCase() === o.label.trim().toLowerCase()))
        if (missing.length) issues.push({ stepId: s.id, severity: 'warning', message: `“${missing.map((m) => m.label).join('”, “')}” isn’t an option of ${f.label}, so that answer won’t be saved.` })
      }
    }
    if (s.type === 'condition') {
      branchesOf(d).forEach((b, bi) => {
        const where = bi === 0 ? 'If' : `Else if ${bi}`
        b.rules.forEach((r, n) => {
          const which = `${where}, condition ${n + 1}: `
          const f = fieldById(r.field)
          if (!f) issues.push({ stepId: s.id, severity: 'error', message: `${which}pick the field it checks.` })
          else if (needsValue(r.op) && !r.value?.toString().trim()) issues.push({ stepId: s.id, severity: 'error', message: `${which}pick the value ${fieldLabel(f)} is compared with.` })
        })
      })
    }
    if (s.type === 'assign') {
      const n = (d.agents ?? []).filter(agentById).length
      if (n === 0) issues.push({ stepId: s.id, severity: 'error', message: 'Pick at least one agent.' })
    }
    if (s.type === 'aiAgent' && d.mode !== 'unassigned' && !(d.agents ?? []).some(agentById)) {
      issues.push({ stepId: s.id, severity: 'error', message: 'Pick who gets the chat if the AI agent hands over.' })
    }
  }
  return issues
}

// ---------- Describing steps ----------

export function describeRoute(mode: RouteMode | undefined, ids: string[] = []) {
  const names = ids.filter(agentById).map(firstName)
  if (mode === 'unassigned') return 'Unassigned queue'
  if (names.length === 0) return mode === 'one' ? 'No agent picked' : 'No agents picked'
  if (mode === 'one') return names[0]
  return `Round robin · ${names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} +${names.length - 2}`}`
}
export function describeRule(r: Rule) {
  const f = fieldById(r.field)
  if (!f) return 'No field picked yet'
  const v = r.value?.trim()
  const val = !needsValue(r.op) ? '' : f.type === 'number' && v ? ` ${Number(v).toLocaleString()}` : v ? ` ${v}` : ' …'
  // Yes or No fields read as states: "VIP is Yes", "VIP is empty".
  if (f.type === 'yesno' && r.op === 'isNotSet') return `${fieldLabel(f)} is empty`
  return `${fieldLabel(f)} ${operatorLabel[r.op ?? 'is']}${val}`
}
/** The whole condition in one line, rules joined by "and" or "or". */
export function describeCondition(d: StepData) {
  return describeBranch(branchesOf(d)[0])
}
export const describeBranch = (b: Branch) => b.rules.map(describeRule).join(b.match === 'any' ? ' or ' : ' and ')
export const conditionOutLabel = (d: StepData) => (fieldById(d.field) ? describeCondition(d) : 'True')

// ---------- Running a condition (test mode) ----------

export type Visitor = { loggedIn: boolean; values: Record<string, string> }
export function evaluate(d: StepData, visitor: Visitor): boolean {
  return evaluateBranch(branchesOf(d)[0], visitor)
}
export const evaluateBranch = (b: Branch, visitor: Visitor) =>
  b.match === 'any' ? b.rules.some((r) => evaluateRule(r, visitor)) : b.rules.every((r) => evaluateRule(r, visitor))
/** Which output a visitor takes: the first branch that holds, else the last output (Else). */
export function pickOut(s: Step, visitor: Visitor): number {
  const i = branchesOf(s.data).findIndex((b) => evaluateBranch(b, visitor))
  return i >= 0 ? i : s.outs.length - 1
}
export function evaluateRule(d: Rule, visitor: Visitor): boolean {
  const f = fieldById(d.field)
  if (!f) return false
  const raw = visitor.loggedIn ? visitor.values[f.id]?.trim() ?? '' : ''
  if (d.op === 'isSet') return raw !== ''
  if (d.op === 'isNotSet') return raw === ''
  if (raw === '') return false // a detail the visitor doesn't have: the condition is not met (PRD §8)
  const v = (d.value ?? '').trim()
  switch (d.op) {
    case 'is': return f.type === 'number' ? Number(raw) === Number(v) : raw.toLowerCase() === v.toLowerCase()
    case 'isNot': return f.type === 'number' ? Number(raw) !== Number(v) : raw.toLowerCase() !== v.toLowerCase()
    case 'contains': return raw.toLowerCase().includes(v.toLowerCase())
    case 'gt': return Number(raw) > Number(v)
    case 'lt': return Number(raw) < Number(v)
    case 'before': return raw < v
    case 'after': return raw > v
    default: return false
  }
}

// ---------- Flows and templates ----------

export type Flow = { id: string; name: string; draft: Graph; saved: Graph | null; live: boolean; editedAt: string; /** Who saved it last. */ editedBy?: string }
/** Compares what a flow does, not where its cards sit on the canvas. */
const shape = (g: Graph | null) => JSON.stringify(g?.steps.map(({ x: _x, y: _y, ...rest }) => rest) ?? null)
export const sameGraph = (a: Graph | null, b: Graph | null) => shape(a) === shape(b)

type Spec = { type: StepType; data?: StepData; outs?: { label: string; fallback?: boolean; next?: Spec }[]; next?: Spec }
function build(spec: Spec, steps: Step[]): string {
  const s = newStep(spec.type)
  if (spec.data) s.data = { ...s.data, ...spec.data }
  // A spec's "fallback" branch becomes a visible "Others" button.
  if (spec.outs) s.outs = spec.outs.map((o) => ({ id: uid('o'), label: o.fallback ? 'Others' : o.label, to: o.next ? build(o.next, steps) : null }))
  else if (spec.next && s.outs[0]) s.outs[0].to = build(spec.next, steps)
  if (s.type === 'condition') s.outs[0].label = conditionOutLabel(s.data)
  steps.push(s)
  return s.id
}
export function graphFrom(spec: Spec | null): Graph {
  const steps: Step[] = []
  const start: Step = { id: uid('start'), type: 'start', x: 0, y: 0, data: {}, outs: [{ id: uid('o'), label: 'Next', to: spec ? build(spec, steps) : null }] }
  return { steps: [start, ...steps] }
}

export type TemplateId = 'reasonAi' | 'reasonPerson' | 'blank'
export const templates: { id: TemplateId; label: string; description: string }[] = [
  { id: 'reasonAi', label: 'Reason for contact, then AI agent, then a person', description: 'Users pick a reason. Billing goes straight to finance; the rest go to the AI agent, which hands over to a round robin.' },
  { id: 'reasonPerson', label: 'Reason for contact, then a person', description: 'Users pick a reason and each reason reaches the agents who handle it.' },
  { id: 'blank', label: 'Blank flow', description: 'Start from an empty canvas.' },
]

export function templateGraph(id: TemplateId): Graph {
  if (id === 'blank') return graphFrom(null)
  if (id === 'reasonAi') {
    return graphFrom({
      type: 'buttons', data: { text: 'Hi there 👋 Welcome to Install Partners support. What can we help you with today?', saveTo: 'reason' },
        outs: [
          { label: 'Billing', next: { type: 'question', data: { text: 'What’s your account number?', saveTo: 'accountNumber' }, next: { type: 'assign', data: { mode: 'roundRobin', agents: ['meera', 'karan'] } } } },
          { label: 'Existing project', next: { type: 'aiAgent', data: { mode: 'roundRobin', agents: ['priya', 'rahul'] } } },
          { label: 'Something else', next: { type: 'aiAgent', data: { mode: 'unassigned', agents: [] } } },
        ],
    })
  }
  return graphFrom({
    type: 'buttons', data: { text: 'Hi! What can we help you with?', saveTo: 'reason' },
    outs: [
      { label: 'Billing', next: { type: 'assign', data: { mode: 'roundRobin', agents: [] } } },
      { label: 'Something else', next: { type: 'assign', data: { mode: 'roundRobin', agents: [] } } },
    ],
  })
}

/** The flows that already exist on Chat-Support: one live, one draft that isn't finished. */
export function seedFlows(): Flow[] {
  const live = graphFrom({
    type: 'buttons', data: { text: 'Hi there 👋 Thanks for reaching out to Install Partners. Who are we talking to?', saveTo: 'customerType' },
      outs: [
        { label: 'Homeowner', next: { type: 'buttons', data: { text: 'What do you need help with?', saveTo: 'reason' }, outs: [
          { label: 'Billing', next: { type: 'assign', data: { mode: 'roundRobin', agents: ['meera', 'karan'] } } },
          { label: 'New installation', next: { type: 'aiAgent', data: { mode: 'roundRobin', agents: ['priya', 'rahul'] } } },
        ] } },
        { label: 'Contractor', next: { type: 'question', data: { text: 'What’s your account number?', saveTo: 'accountNumber' }, next: {
          type: 'condition', data: { field: 'mrr', op: 'gt', value: '1000' },
          outs: [
            { label: 'MRR', next: { type: 'assign', data: { mode: 'one', agents: ['priya'] } } },
            { label: 'Otherwise', next: { type: 'aiAgent', data: { mode: 'roundRobin', agents: ['priya', 'rahul', 'karan'] } } },
          ],
        } } },
        { label: 'Anything else', fallback: true, next: { type: 'aiAgent', data: { mode: 'unassigned', agents: [] } } },
      ],
  })
  const draft = graphFrom({
    type: 'buttons', data: { text: 'What’s this about?', saveTo: 'reason' },
    outs: [
      { label: 'Billing', next: { type: 'condition', data: { field: 'plan', op: 'is', value: 'Enterprise' }, outs: [
        { label: 'x', next: { type: 'assign', data: { mode: 'one', agents: ['meera'] } } },
        { label: 'Otherwise' },
      ] } },
      { label: 'Existing project', next: { type: 'aiAgent', data: { mode: 'roundRobin', agents: [] } } },
      { label: 'New installation' },
      { label: 'Something else' },
    ],
  })
  // Uses only the four fields the real Omni account has: Reason for contact, Account number, Plan and MRR.
  const triage = graphFrom({
    type: 'buttons', data: { text: 'Hi there 👋 Thanks for reaching out. What do you need help with?', saveTo: 'reason' },
      outs: [
        { label: 'Billing', next: { type: 'question', data: { text: 'What’s your account number?', saveTo: 'accountNumber' }, next: { type: 'assign', data: { mode: 'roundRobin', agents: ['priya', 'rahul'] } } } },
        { label: 'Refund', next: { type: 'question', data: { text: 'What’s your account number?', saveTo: 'accountNumber' }, next: { type: 'assign', data: { mode: 'one', agents: ['meera'] } } } },
        { label: 'New installation', next: {
          type: 'condition', data: { field: 'plan', op: 'is', value: 'Enterprise', more: [{ id: 'r-mrr', field: 'mrr', op: 'gt', value: '1000' }], match: 'any' },
          outs: [
            { label: 'True', next: { type: 'assign', data: { mode: 'one', agents: ['karan'] } } },
            { label: 'Otherwise', next: { type: 'aiAgent', data: { mode: 'one', agents: ['meera'] } } },
          ],
        } },
        { label: 'Anything else', fallback: true, next: { type: 'end', data: { text: 'No problem. We’ll reply by email within a day.' } } },
      ],
  })
  // An online store: the flow saves the Topic, and checks the Country Omni already knows.
  const store = graphFrom({
    type: 'buttons', data: { text: 'Hi! 👋 How can we help today? What’s this about?', saveTo: 'topic' },
      outs: [
        { label: 'Delivery', next: { type: 'aiAgent', data: { mode: 'roundRobin', agents: ['priya', 'rahul'] } } },
        { label: 'Returns', next: {
          type: 'condition', data: { field: 'country', op: 'is', value: 'India' },
          outs: [
            { label: 'True', next: { type: 'assign', data: { mode: 'one', agents: ['karan'] } } },
            { label: 'Otherwise', next: { type: 'assign', data: { mode: 'roundRobin', agents: ['meera', 'arjun'] } } },
          ],
        } },
        { label: 'Anything else', fallback: true, next: { type: 'end', data: { text: 'We’ll email you within a day.' } } },
      ],
  })
  return [
    { id: 'f4', name: 'Store help', draft: store, saved: store, live: false, editedAt: '26 Nov 2026', editedBy: 'Meera Iyer' },
    { id: 'f3', name: 'Support triage', draft: triage, saved: triage, live: false, editedAt: '26 Nov 2026', editedBy: 'Karan Singh' },
    { id: 'f1', name: 'Homeowners and contractors', draft: live, saved: live, live: true, editedAt: '12 Nov 2026', editedBy: 'John Cole' },
    { id: 'f2', name: 'Billing triage', draft, saved: null, live: false, editedAt: '15 Nov 2026' },
  ]
}

// ---------- Matching a typed reply to a Buttons step's options ----------
// The visitor can type instead of tapping (PRD §7). Typos and phrasing shouldn't send them down "Anything else", so:
// exact → pick it; likely (a near miss) → ask "Did you mean …?"; ambiguous → offer just the close options; none → the PRD's
// repeat-once-then-"Anything else" rule. A pure function, so the real flow engine can run the same rules on the server.

export type OptionMatch =
  | { kind: 'exact'; index: number; rule: 'same' | 'number' | 'plural' | 'contains' }
  | { kind: 'likely'; index: number; rule: 'typo' }
  | { kind: 'ambiguous'; candidates: number[] }
  | { kind: 'none' }

const normalise = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
const singular = (w: string) => (w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)
const singularAll = (s: string) => s.split(' ').map(singular).join(' ')

/** Edit distance with swaps counted as one (so "refnud" is 1 away from "refund"). */
function distance(a: string, b: string) {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}
/** How many letters may be off: none for short words like "Yes"/"No", 1 up to 6 letters, 2 beyond. */
const allowedTypos = (len: number) => (len <= 3 ? 0 : len <= 6 ? 1 : 2)

export function matchOption(reply: string, options: string[]): OptionMatch {
  const r = normalise(reply)
  const opts = options.map(normalise)
  if (!r) return { kind: 'none' }
  // 1. The same text, or 2. the option's number ("2" picks the second button)
  const same = opts.indexOf(r)
  if (same >= 0) return { kind: 'exact', index: same, rule: 'same' }
  if (/^\d+$/.test(r) && Number(r) >= 1 && Number(r) <= opts.length) return { kind: 'exact', index: Number(r) - 1, rule: 'number' }
  // 3. Plural or singular of it ("refunds" → Refund)
  const plural = opts.findIndex((o) => o && singularAll(o) === singularAll(r))
  if (plural >= 0) return { kind: 'exact', index: plural, rule: 'plural' }
  // 4. Contains the option as whole words ("I want a refund" → Refund); two options in one reply is ambiguous
  const words = ` ${singularAll(r)} `
  const contained = opts.map((o, i) => (o && words.includes(` ${singularAll(o)} `) ? i : -1)).filter((i) => i >= 0)
  if (contained.length === 1) return { kind: 'exact', index: contained[0], rule: 'contains' }
  if (contained.length > 1) return { kind: 'ambiguous', candidates: contained }
  // 5. A typo: compare the option with the whole reply and with each run of words as long as the option
  const rw = r.split(' ')
  const scored = opts.map((o, i) => {
    if (!o) return { i, d: Infinity }
    const n = o.split(' ').length
    let best = distance(r, o)
    for (let k = 0; k + n <= rw.length; k++) best = Math.min(best, distance(rw.slice(k, k + n).join(' '), o))
    return { i, d: best <= allowedTypos(o.length) ? best : Infinity }
  }).filter((x) => x.d !== Infinity)
  if (scored.length === 0) return { kind: 'none' }
  const min = Math.min(...scored.map((x) => x.d))
  const best = scored.filter((x) => x.d === min)
  return best.length === 1 ? { kind: 'likely', index: best[0].i, rule: 'typo' } : { kind: 'ambiguous', candidates: best.map((x) => x.i) }
}
