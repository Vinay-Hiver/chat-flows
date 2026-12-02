// Flows › Test flow opens the chat widget (/chat-interaction?flow=1) in a new tab. The flow and the inbox's custom fields
// travel there through localStorage, since each tab has its own copy of the prototype's data.
import type { CustomField, Graph } from './model'

const KEY = 'hot-flow-test'

export type FlowTest = { name: string; graph: Graph; fields: CustomField[] }

export function saveFlowTest(t: FlowTest) {
  try { localStorage.setItem(KEY, JSON.stringify(t)) } catch { /* storage full: the widget falls back to its scripted chat */ }
}

export function loadFlowTest(): FlowTest | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}
