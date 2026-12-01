// Creating a custom field, in two places that share these parts:
// - full screen (Chat-Support › Custom fields): pick a type in a 2×2 grid, then the form with a live preview beside it;
// - side sheet (flow builder, "Create a new field" when saving an answer): pick a type from a list, then the form with
//   availability settings (and an AI prompt for text fields).
// Either way the field lands in the same list, so it shows in the Custom fields table and in the builder's pickers.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/Icon'
import type { IconName } from '../../icons/iconData'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Checkbox } from '../../components/Checkbox'
import { Switch } from '../../components/Switch'
import { addCustomField } from './model'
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
  label: string; description: string; showInfo: boolean; options: string[]; aiPrompt: string
  availability: { ticketsOnly: boolean; ticketForms: boolean; webForms: boolean }
}
const emptyDraft: Draft = { label: '', description: '', showInfo: false, options: [''], aiPrompt: '', availability: { ticketsOnly: false, ticketForms: true, webForms: true } }

/** The form state and what Save writes. Dropdowns need a name and at least one value. */
export function useFieldDraft(type: FieldType) {
  const [d, setD] = useState<Draft>(emptyDraft)
  const values = d.options.map((o) => o.trim()).filter(Boolean)
  const valid = d.label.trim() !== '' && (type !== 'dropdown' || values.length > 0)
  const save = (): CustomField => addCustomField({
    label: d.label.trim(), type, scope: 'Chat', description: d.description.trim() || undefined, showInfo: d.showInfo,
    options: type === 'dropdown' ? [...new Set(values)] : undefined,
    aiPrompt: type === 'text' ? d.aiPrompt.trim() || undefined : undefined,
    availability: d.availability,
  })
  return { d, setD, valid, save }
}

/** Name, description, the info-icon checkbox and, for dropdowns, the list of values. */
export function FieldFields({ type, d, setD, infoLabel }: { type: FieldType; d: Draft; setD: (fn: (d: Draft) => Draft) => void; infoLabel: string }) {
  // Values: typing in the last row adds a fresh empty row under it; clearing a row (other than the last) removes it.
  const setOption = (i: number, v: string) => setD((x) => {
    let next = x.options.map((o, n) => (n === i ? v : o))
    if (i === next.length - 1 && v.trim()) next = [...next, '']
    next = next.filter((o, n) => o !== '' || n === next.length - 1)
    return { ...x, options: next }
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
          {d.options.map((o, i) => (
            <div key={i} className="cf-value">
              <span className="cf-value__handle" aria-hidden="true"><Icon name="drag" size={14} /></span>
              <Input fullWidth placeholder="Please enter the field value" maxLength={50} suffix={{ count: true }} value={o} onChange={(e) => setOption(i, e.target.value)} aria-label={`Value ${i + 1}`} />
            </div>
          ))}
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
export function CustomFieldSheet({ types, onClose, onCreated }: { types?: FieldType[]; onClose: () => void; onCreated: (f: CustomField) => void }) {
  const only = types && types.length === 1 ? types[0] : null
  const [type, setType] = useState<FieldType | null>(only)
  return (
    <div className="cf-sheet-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <aside className="cf-sheet" role="dialog" aria-modal="true" aria-label="New custom field">
        {type ? <SheetForm key={type} type={type} onBack={only ? onClose : () => setType(null)} onClose={onClose} onCreated={onCreated} /> : (
          <>
            <header className="cf-sheet__head">
              <Button variant="ghost" size="sm" iconOnly aria-label="Close" onClick={onClose}><Icon name="arrowback" size={16} /></Button>
              <h2>New Custom Field</h2>
            </header>
            <div className="cf-sheet__body"><FieldTypePicker layout="list" types={types} onPick={setType} /></div>
          </>
        )}
      </aside>
    </div>
  )
}

function SheetForm({ type, onBack, onClose, onCreated }: { type: FieldType; onBack: () => void; onClose: () => void; onCreated: (f: CustomField) => void }) {
  const { d, setD, valid, save } = useFieldDraft(type)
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
