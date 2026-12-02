// Creating a custom field, in two places that share these parts:
// - full screen (Chat-Support › Custom fields): pick a type in a 2×2 grid, then the form with a live preview beside it;
// - side sheet (flow builder, "Create a new field" when saving an answer): pick a type from a list, then the form with
//   availability settings (and an AI prompt for text fields).
// Either way the field lands in the same list, so it shows in the Custom fields table and in the builder's pickers.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/Icon'
import type { IconName } from '../../icons/iconData'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Checkbox } from '../../components/Checkbox'
import { Switch } from '../../components/Switch'
import { addCustomField } from './model'
import { SortableList, SortableRow } from './Sortable'
import type { CustomField, FieldType } from './model'
import './CustomFields.css'

export const FIELD_TYPES: { type: FieldType; label: string; description: string; icon: IconName }[] = [
  { type: 'dropdown', label: 'Dropdown', description: 'Choose one option in the menu of choices', icon: 'dropdownrepresentation' },
  { type: 'date', label: 'Date', description: 'Select a date from the calendar', icon: 'calander' },
  { type: 'number', label: 'Number', description: 'Enter the number with no decimals', icon: 'hashnumber' },
  { type: 'text', label: 'Text', description: 'Use text to add additional information', icon: 'text' },
]

/** The four field types as cards: a 2×2 grid on the page, a single column in the side sheet. */
export function FieldTypePicker({ layout, types, onPick }: { layout: 'grid' | 'list'; types?: FieldType[]; onPick: (t: FieldType) => void }) {
  return (
    <div className={`cf-types cf-types--${layout}`} role="list">
      {FIELD_TYPES.filter((t) => !types || types.includes(t.type)).map((t) => (
        <button key={t.type} type="button" role="listitem" className="cf-type" onClick={() => onPick(t.type)}>
          <Icon name={t.icon} size={16} />
          <span className="cf-type__text"><b>{t.label}</b><span>{t.description}</span></span>
        </button>
      ))}
    </div>
  )
}

const Required = ({ children }: { children: ReactNode }) => <>{children} <span className="cf-req">*</span></>

type Draft = {
  label: string; description: string; showInfo: boolean; options: { id: string; v: string }[]; aiPrompt: string
  availability: { ticketsOnly: boolean; ticketForms: boolean; webForms: boolean }
}
let rowSeq = 0
const row = (v = '') => ({ id: `v${rowSeq++}`, v })
const emptyDraft = (): Draft => ({ label: '', description: '', showInfo: false, options: [row()], aiPrompt: '', availability: { ticketsOnly: false, ticketForms: true, webForms: true } })

/** The form state and what Save writes. Dropdowns need a name and at least one value. */
export function useFieldDraft(type: FieldType, prefill?: string[], sourceStep?: string) {
  const [d, setD] = useState<Draft>(() => {
    const base = emptyDraft()
    return prefill?.length ? { ...base, options: [...prefill.map((v) => row(v)), row()] } : base
  })
  const values = d.options.map((o) => o.v.trim()).filter(Boolean)
  const valid = d.label.trim() !== '' && (type !== 'dropdown' || values.length > 0)
  const save = (): CustomField => addCustomField({
    label: d.label.trim(), type, scope: 'Chat', description: d.description.trim() || undefined, showInfo: d.showInfo,
    options: type === 'dropdown' ? [...new Set(values)] : undefined,
    aiPrompt: type === 'text' ? d.aiPrompt.trim() || undefined : undefined,
    availability: d.availability,
    sourceStep,
  })
  return { d, setD, valid, save }
}

/** Name, description, the info-icon checkbox and, for dropdowns, the list of values. */
export function FieldFields({ type, d, setD, infoLabel }: { type: FieldType; d: Draft; setD: (fn: (d: Draft) => Draft) => void; infoLabel: string }) {
  // Values: typing in the last row adds a fresh empty row under it; clearing a row (other than the last) removes it.
  const setOption = (i: number, v: string) => setD((x) => {
    let next = x.options.map((o, n) => (n === i ? { ...o, v } : o))
    if (i === next.length - 1 && v.trim()) next = [...next, row()]
    next = next.filter((o, n) => o.v !== '' || n === next.length - 1)
    return { ...x, options: next }
  })
  // Rows that exist when the form opens don't animate; rows added while typing ease in.
  const initialRows = useRef(new Set(d.options.map((o) => o.id)))
  // Drag to reorder; the empty row for the next value stays last.
  const moveOption = (from: number, to: number) => setD((x) => {
    const filled = x.options.slice(0, -1)
    if (from >= filled.length || to >= filled.length) return x
    const [it] = filled.splice(from, 1)
    filled.splice(to, 0, it)
    return { ...x, options: [...filled, x.options[x.options.length - 1]] }
  })
  // Delete a value; the empty row for the next value always stays at the end.
  const removeOption = (i: number) => setD((x) => {
    const next = x.options.filter((_, n) => n !== i)
    return { ...x, options: next.length && next[next.length - 1].v === '' ? next : [...next, row()] }
  })
  return (
    <>
      <Input label={<Required>Field name</Required>} fullWidth placeholder="Please enter the field name" maxLength={50} suffix={{ count: true }} value={d.label} onChange={(e) => setD((x) => ({ ...x, label: e.target.value }))} />
      <div className="cf-group">
        <Input label="Description" fullWidth placeholder="Enter description here (Optional)" maxLength={150} suffix={{ count: true }} value={d.description} onChange={(e) => setD((x) => ({ ...x, description: e.target.value }))} />
        <Checkbox label={infoLabel} checked={d.showInfo} onChange={(e) => setD((x) => ({ ...x, showInfo: e.target.checked }))} />
      </div>
      {type === 'dropdown' && (
        <div className="cf-values">
          <span className="cf-label"><Required>Field Value</Required></span>
          <SortableList ids={d.options.map((o) => o.id)} onMove={moveOption} className="cf-values__list">
            {d.options.map((o, i) => (
              <SortableRow key={o.id} id={o.id} label={`Value ${i + 1}, drag to reorder`} className={`cf-value${initialRows.current.has(o.id) ? '' : ' is-entering'}`} disabled={i === d.options.length - 1}>
                <Input fullWidth placeholder="Please enter the field value" maxLength={50} suffix={{ count: true }} value={o.v} onChange={(e) => setOption(i, e.target.value)} aria-label={`Value ${i + 1}`} />
                {/* Always shown; enabled once the row has text. */}
                <Button variant="ghost" size="sm" iconOnly aria-label={`Delete value ${i + 1}`} title="Delete" disabled={!o.v.trim()} onClick={() => removeOption(i)}><Icon name="delete" size={16} /></Button>
              </SortableRow>
            ))}
          </SortableList>
        </div>
      )}
    </>
  )
}

/** What the agent will see for this field in the Agent Workspace. */
export function FieldPreview({ type }: { type: FieldType }) {
  const label = FIELD_TYPES.find((t) => t.type === type)!.label
  return (
    <aside className="cf-preview" aria-label="Preview">
      <h3>Preview</h3>
      <p>This is what agents will see when they interact with this field in Agent Workspace.</p>
      <div className="cf-preview__row">
        <span className="cf-preview__name">{label}</span>
        {type === 'dropdown' && <span className="cf-preview__ph">Select an option</span>}
        {type === 'date' && <span className="cf-preview__ph">Select a date</span>}
        {type === 'number' && <Input fullWidth placeholder="e.g. 12345" inputMode="numeric" />}
        {type === 'text' && <Input fullWidth placeholder="Enter text here" />}
      </div>
    </aside>
  )
}

/** Availability settings and the AI prompt, shown only in the side sheet. */
export function FieldAvailability({ type, d, setD }: { type: FieldType; d: Draft; setD: (fn: (d: Draft) => Draft) => void }) {
  const set = (k: keyof Draft['availability'], on: boolean) => setD((x) => ({ ...x, availability: { ...x.availability, [k]: on } }))
  const rows: [keyof Draft['availability'], string, string][] = [
    ['ticketsOnly', 'Use only in Tickets', 'Hide this field from conversations.'],
    ['ticketForms', 'Show in Tickets Forms', 'Available to your team when creating a Ticket.'],
    ['webForms', 'Show in Web Forms', 'Available to add when creating customer-facing forms.'],
  ]
  return (
    <>
      <section className="cf-avail">
        <h4>Availability settings</h4>
        {rows.map(([k, title, desc]) => (
          <label key={k} className="cf-avail__row">
            <span><b>{title}</b><span>{desc}</span></span>
            <Switch checked={d.availability[k]} onChange={(e) => set(k, e.target.checked)} aria-label={title} />
          </label>
        ))}
      </section>
      {type === 'text' && (
        <Input label="AI Prompt" fullWidth placeholder="Enter a prompt to guide AI-generated responses for this field" value={d.aiPrompt} onChange={(e) => setD((x) => ({ ...x, aiPrompt: e.target.value }))} />
      )}
    </>
  )
}

/** Side sheet over the flow builder: pick a type, fill in the field, Save. Only offers the types the step can save into. */
const FADE_MS = 180 // crossfade length: the old screen fades out while the new one fades in

type View = { key: string; type: FieldType | null; leaving: boolean }
let viewSeq = 0

export function CustomFieldSheet({ types, onClose, onCreated, container, prefill, sourceStep }: { types?: FieldType[]; onClose: () => void; onCreated: (f: CustomField) => void; container?: HTMLElement | null; /** Open straight on a Dropdown form with these values. */ prefill?: string[]; sourceStep?: string }) {
  const only = prefill ? 'dropdown' : types && types.length === 1 ? types[0] : null
  // Screens are a short list: changing screen marks the current one as leaving and adds the next, so both are on
  // screen together for one crossfade (no gap), then the old one is removed. Keys keep each screen's state while it fades.
  const [views, setViews] = useState<View[]>([{ key: `v${viewSeq++}`, type: only, leaving: false }])
  const [leaving, setLeaving] = useState(false)
  const go = (type: FieldType | null) => {
    setViews((vs) => [...vs.map((v) => ({ ...v, leaving: true })), { key: `v${viewSeq++}`, type, leaving: false }])
    window.setTimeout(() => setViews((vs) => vs.filter((v) => !v.leaving)), FADE_MS)
  }
  // Leaving: fade this out while the step's own content fades back in (both at once), then unmount.
  const leave = (then: () => void) => {
    setLeaving(true)
    container?.classList.remove('is-covered')
    window.setTimeout(then, FADE_MS)
  }
  const close = () => leave(onClose)
  const created = (f: CustomField) => leave(() => onCreated(f))
  // Inside the step panel: the panel stays put, its own content fades out and this takes its place.
  useEffect(() => {
    if (!container) return
    container.classList.add('is-covered')
    return () => container.classList.remove('is-covered')
  }, [container])
  const content = (
    <div className="cf-sheet__views">
      {views.map((v) => (
        <div key={v.key} className={`cf-sheet__view${v.leaving || leaving ? ' is-fading' : ''}`} aria-hidden={v.leaving || undefined}>
          {v.type ? <SheetForm type={v.type} prefill={prefill} sourceStep={sourceStep} onBack={only ? close : () => go(null)} onClose={close} onCreated={created} /> : (
            <>
              <header className="cf-sheet__head">
                <Button variant="ghost" size="sm" iconOnly aria-label="Back" onClick={close}><Icon name="arrowback" size={16} /></Button>
                <h2>New Custom Field</h2>
              </header>
              <div className="cf-sheet__body"><FieldTypePicker layout="list" types={types} onPick={(t) => go(t)} /></div>
            </>
          )}
        </div>
      ))}
    </div>
  )
  if (container) return createPortal(<aside className="cf-sheet cf-sheet--inline" role="region" aria-label="New custom field">{content}</aside>, container)
  return (
    <div className="cf-sheet-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <aside className="cf-sheet" role="dialog" aria-modal="true" aria-label="New custom field">{content}</aside>
    </div>
  )
}

function SheetForm({ type, onBack, onClose, onCreated, prefill, sourceStep }: { type: FieldType; onBack: () => void; onClose: () => void; onCreated: (f: CustomField) => void; prefill?: string[]; sourceStep?: string }) {
  const { d, setD, valid, save } = useFieldDraft(type, prefill, sourceStep)
  const label = FIELD_TYPES.find((t) => t.type === type)!.label
  return (
    <>
      <header className="cf-sheet__head">
        <Button variant="ghost" size="sm" iconOnly aria-label="Back" onClick={onBack}><Icon name="arrowback" size={16} /></Button>
        <h2>{label} field</h2>
      </header>
      <div className="cf-sheet__body">
        <FieldFields type={type} d={d} setD={setD} infoLabel="Show description in an info icon to your team" />
        <hr className="cf-divider" />
        <FieldAvailability type={type} d={d} setD={setD} />
      </div>
      <footer className="cf-sheet__foot">
        <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" disabled={!valid} onClick={() => onCreated(save())}>Save</Button>
      </footer>
    </>
  )
}
