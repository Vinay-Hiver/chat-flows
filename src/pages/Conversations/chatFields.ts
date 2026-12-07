import { useEffect, useState } from 'react'
import { useCustomFields } from '../Flows/model'
import type { CustomFieldValue } from '../../patterns/RightPanel/CustomFields'

/**
 * Each chat's custom field values (Chat-Support › Custom fields), by conversation id. A flow fills them as the user
 * answers; agents can change them in the right panel. Kept in localStorage, so every tab sees the same values.
 */
type Values = Record<string, Record<string, string>>

const KEY = 'hot-chat-fields'
const EVENT = 'hot-chat-fields'

function read(): Values {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} }
}
function write(v: Values) {
  try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* storage full: nothing to keep */ }
  window.dispatchEvent(new Event(EVENT))
}

/** Sets one field on a chat; an empty value clears it. */
export function setChatField(chatId: string, fieldId: string, value: string | undefined) {
  const all = read()
  const mine = { ...(all[chatId] ?? {}) }
  if (value?.trim()) mine[fieldId] = value
  else delete mine[fieldId]
  write({ ...all, [chatId]: mine })
}

/** Replaces all of a chat's values (a fresh test run). */
export function resetChatFields(chatId: string, values: Record<string, string> = {}) {
  write({ ...read(), [chatId]: values })
}

function useValues() {
  const [v, setV] = useState(read)
  useEffect(() => {
    const on = () => setV(read())
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) on() }
    window.addEventListener(EVENT, on)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener('storage', onStorage) }
  }, [])
  return v
}

/** The chat's custom fields, in the order of Chat-Support › Custom fields (only the ones switched on), with its values. */
export function useChatFields(chatId: string | undefined): CustomFieldValue[] {
  const defs = useCustomFields()
  const values = useValues()
  const mine = (chatId && values[chatId]) || {}
  return defs.filter((f) => f.enabled !== false).map((f) => ({ id: f.id, label: f.label, kind: f.type as CustomFieldValue['kind'] /* conversation fields never use url/yesno */, options: f.options, value: mine[f.id] }))
}
