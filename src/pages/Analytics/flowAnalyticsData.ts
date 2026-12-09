// Sample data for Analytics › Chat flows (PRD §7 "See how flows perform"). Each flow's saved version is walked by
// simulated visitors over the last 90 days, so the numbers follow the real steps, buttons and branches.
import { branchesOf, buttonLabel, conditionOutName, describeBranch, customFields, customerFields, fieldById, pickOut, stepById, stepTitle } from '../Flows/model'
import type { Flow, Graph, Step } from '../Flows/model'

export type ResolvedBy = 'flow' | 'ai' | 'person' | 'abandoned'
export type Ending = 'aiAgent' | 'assign' | 'end' | 'unassigned'

/** One chat that started a flow. */
export type FlowChat = {
  id: string
  flowId: string
  inbox: string
  at: number
  /** Steps reached, in order. */
  path: string[]
  /** Outputs taken at buttons and conditions (branches). */
  outs: string[]
  /** The step the visitor stopped at, when they left mid-flow. */
  droppedAt?: string
  ending?: Ending
  /** Reached a person: an Assign step, the AI agent handing over, or the unassigned queue. */
  handed: boolean
  resolvedBy: ResolvedBy
  /** Custom field values on the chat: what Omni knew, plus what the flow saved. */
  fields: Record<string, string>
}

const DAY = 86_400_000
export const TODAY = new Date(new Date().setHours(23, 59, 59, 0))

/** A small seeded random number generator, so the sample data is the same on every load. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)

/** How often a visitor leaves at each kind of step. */
const DROP: Partial<Record<Step['type'], number>> = { message: 0.02, buttons: 0.07, question: 0.12 }
const SAMPLE_ANSWERS = ['ACC-48213', 'ORD-10027', 'Kitchen remodel', '48213', 'INV-2290', 'Need help with my order', 'ORD-55120']

function knownVisitor(r: () => number): Record<string, string> {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const v: Record<string, string> = {}
  // Roughly a third are anonymous: Omni knows nothing about them, so conditions on these fields aren't met.
  if (r() < 0.33) return v
  v.plan = pick(['Free', 'Starter', 'Pro', 'Pro', 'Enterprise'])
  v.customerType = pick(['Homeowner', 'Homeowner', 'Contractor', 'Business'])
  v.country = pick(['India', 'United States', 'United States'])
  v.mrr = String(pick([0, 120, 450, 900, 1200, 2400, 5000]))
  // Their linked Contact and Account fields; some are simply empty in Customers.
  for (const f of customerFields) {
    if (r() < 0.2) continue
    if (f.options) v[f.id] = pick(f.options)
    else if (f.type === 'number') v[f.id] = String(pick([5, 12, 25, 40, 120, 450, 1100, 2400]))
  }
  return v
}

function walk(flow: Flow, g: Graph, r: () => number, i: number): FlowChat {
  const fields = knownVisitor(r)
  const chat: FlowChat = { id: `${flow.id}-${i}`, flowId: flow.id, inbox: r() < 0.8 ? 'chat-support' : 'website-chat', at: 0, path: [], outs: [], handed: false, resolvedBy: 'abandoned', fields }
  let step = g.steps.find((s) => s.type === 'start')
  for (let guard = 0; step && guard < 40; guard++) {
    chat.path.push(step.id)
    if (r() < (DROP[step.type] ?? 0)) { chat.droppedAt = step.id; return chat }
    const d = step.data
    let next: string | null | undefined
    switch (step.type) {
      case 'start': case 'message': next = step.outs[0]?.to; break
      case 'buttons': {
        const opts = step.outs.filter((o) => !o.fallback)
        // Earlier buttons get picked more often, as in real menus.
        const weights = opts.map((_, k) => 1 / (k + 1.3))
        let x = r() * weights.reduce((a, b) => a + b, 0)
        const o = opts.find((_, k) => (x -= weights[k]) <= 0) ?? opts[0]
        if (!o) break
        chat.outs.push(o.id)
        const f = fieldById(d.saveTo)
        if (f) fields[f.id] = buttonLabel(step, o)
        next = o.to
        break
      }
      case 'question': {
        const f = fieldById(d.saveTo)
        if (f) fields[f.id] = f.type === 'number' ? String(Math.floor(r() * 5000)) : SAMPLE_ANSWERS[Math.floor(r() * SAMPLE_ANSWERS.length)]
        next = step.outs[0]?.to
        break
      }
      case 'condition': {
        const o = step.outs[pickOut(step, { loggedIn: Object.keys(fields).length > 0, values: fields })]
        if (o) { chat.outs.push(o.id); next = o.to }
        break
      }
      case 'aiAgent': {
        chat.ending = 'aiAgent'
        // The AI agent resolves about 6 in 10; the rest are handed over.
        if (r() < 0.62) chat.resolvedBy = 'ai'
        else { chat.handed = true; chat.resolvedBy = 'person' }
        return chat
      }
      case 'assign': chat.ending = 'assign'; chat.handed = true; chat.resolvedBy = 'person'; return chat
      case 'end': chat.ending = 'end'; chat.resolvedBy = 'flow'; return chat
    }
    const nextStep = next ? stepById(g, next) : undefined
    // A branch that leads nowhere (or a failed step) falls back to the unassigned queue (PRD §9).
    if (!nextStep) { chat.ending = 'unassigned'; chat.handed = true; chat.resolvedBy = 'person'; return chat }
    step = nextStep
  }
  return chat
}

const cache = new Map<string, FlowChat[]>()

/** Sample chats for each flow that has a saved version, over the last 90 days. Flows that are on get more traffic. */
export function chatsFor(flows: Flow[]): FlowChat[] {
  return flows.flatMap((flow) => {
    const g = flow.saved
    if (!g) return []
    const key = `${flow.id}:${JSON.stringify(g).length}:${flow.live}`
    const hit = cache.get(key)
    if (hit) return hit
    const r = rng(hash(flow.id))
    const n = flow.live ? 900 : 260
    const list: FlowChat[] = []
    for (let i = 0; i < n; i++) {
      // Spread over 90 days, a little busier recently and on weekdays.
      const daysAgo = Math.floor(Math.pow(r(), 1.15) * 90)
      const at = TODAY.getTime() - daysAgo * DAY - Math.floor(r() * DAY)
      if ([0, 6].includes(new Date(at).getDay()) && r() < 0.5) continue
      list.push({ ...walk(flow, g, r, i), at })
    }
    cache.set(key, list)
    return list
  })
}

/** "Billing", "If", "Else if", "Else": what a branch is called on the canvas. */
export function branchName(s: Step, outId: string) {
  const i = s.outs.findIndex((o) => o.id === outId)
  const o = s.outs[i]
  if (!o) return ''
  if (s.type === 'buttons') return buttonLabel(s, o)
  return conditionOutName(s, i)
}

/** A condition branch's rule, e.g. "Plan is Pro"; nothing for Else and for buttons. */
export function branchRule(s: Step, outId: string) {
  if (s.type !== 'condition') return undefined
  const b = branchesOf(s.data)[s.outs.findIndex((o) => o.id === outId)]
  return b ? describeBranch(b) : undefined
}

export const stepLabel = (s: Step) => stepTitle(s)

/** Fields a report can break down or filter by: the inbox's dropdowns, plus text fields the flows save into. */
export const reportFields = () => customFields.filter((f) => f.enabled !== false && f.type === 'dropdown')
