// The right panel for the selected step. Every change applies straight away (no Save/Cancel inside the panel).
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/Icon'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Textarea } from '../../components/Textarea'
import { Tabs } from '../../components/Tabs'
import { Popover } from '../../components/Popover'
import { Dropdown } from '../../components/Dropdown'
import type { DropdownOption } from '../../components/Dropdown/Dropdown'
import { Radio, RadioGroup } from '../../components/Radio'
import { Tag } from '../../components/Tag'
import { Checkbox } from '../../components/Checkbox'
import { ListIcon, ListItem } from '../../components/List'
import { Tooltip } from '../../components/Tooltip'
import { CustomFieldSheet } from './CustomFieldForm'
import { useFocusSearch } from '../useFocusSearch'
import { SortableList, SortableRow } from './Sortable'
import { activeFields, conditionFields, customerFields, flowWritable, fieldLabel, hasNamesake, agents, agentById, describeCondition, fieldById, fieldTypeIcon, fieldTypeLabel, fromRules, MAX_RULES, needsValue, operatorLabel, operatorsFor, routeFor, rulesOf, stepMeta, uid, useCustomFields, buttonLabel, branchesOf } from './model'
import type { Branch, CustomField, FieldType, Issue, Operator, Rule, Step, StepData } from './model'

type Props = {
  step: Step
  issues: Issue[]
  onChange: (fn: (s: Step) => Step) => void
  onRemoveOut: (outId: string) => void
  onDelete: () => void
  /** Copies the step, ready to paste from any "+" or "Add step". */
  onDuplicate?: () => void
  onClose: () => void
  onTestFrom: () => void
  /** Hides the error highlights (here and on the canvas) until the next Save. */
  onDismissErrors?: () => void
}

export function Inspector({ step, issues, onChange, onRemoveOut, onDelete, onDuplicate, onClose, onTestFrom, onDismissErrors }: Props) {
  const meta = stepMeta[step.type]
  const setData = (patch: Partial<StepData>) => onChange((s) => ({ ...s, data: { ...s.data, ...patch } }))
  // Several open ends on one step read as one line, not a wall of red.
  const openEnds = issues.filter((i) => i.severity === 'error' && i.outId)
  const errors = [
    ...issues.filter((i) => i.severity === 'error' && !i.outId),
    ...(openEnds.length > 1
      ? [{ ...openEnds[0], message: `${openEnds.length} ${step.type === 'buttons' ? 'buttons' : 'branches'} lead nowhere. Add a next step or an ending under each one.` }]
      : openEnds),
  ]
  const warnings = issues.filter((i) => i.severity === 'warning')

  return (
    <aside className="fb-panel" aria-label={`${meta.label} step`}>
      {/* Figma 30:1938: grey bar, "Edit … block", then Duplicate, Delete, Close (icons 24px apart) */}
      <header className="fb-panel__head fb-panel__head--edit">
        <h2 className="fb-panel__title">{step.type === 'start' ? 'Start' : `Edit ${meta.label} block`}</h2>
        <div className="fb-panel__actions">
          {/* Step actions together, then a divider, then Close (which only hides the panel) */}
          {step.type !== 'start' && (<span className="fb-panel__tools">
            {onDuplicate && <Tooltip content="Duplicate" placement="top" portal><Button variant="ghost" size="sm" iconOnly aria-label="Duplicate step" onClick={onDuplicate}><Icon name="duplicate" size={16} /></Button></Tooltip>}
            <Tooltip content="Delete step" placement="top" portal><Button variant="ghost" size="sm" iconOnly aria-label="Delete step" onClick={onDelete}><Icon name="delete" size={16} /></Button></Tooltip>
          </span>)}
          {step.type !== 'start' && <span className="fb-panel__sep" aria-hidden="true" />}
          <Tooltip content="Close" placement="top" portal><Button variant="ghost" size="sm" iconOnly aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></Button></Tooltip>
        </div>
      </header>

      <div className="fb-panel__body fb-scrollable">
        {(errors.length > 0 || warnings.length > 0) && (
          <div className="fb-issues-inline">
            {errors.length > 0 && (
              <div className="fb-issue is-error">
                <Icon name="erroricon" size={14} />
                {errors.length === 1
                  ? <span className="fb-issue__text">{errors[0].message}</span>
                  : <ul className="fb-issue__text fb-issue__list">{errors.map((i, n) => <li key={n}>{i.message}</li>)}</ul>}
                {onDismissErrors && <Button variant="ghost" size="xs" iconOnly aria-label="Dismiss errors" className="fb-issue__close" onClick={onDismissErrors}><Icon name="close" size={14} /></Button>}
              </div>
            )}
            {warnings.map((i, n) => <div key={`w${n}`} className="fb-issue is-warning"><Icon name="alerttriangle" size={14} /><span>{i.message}</span></div>)}
          </div>
        )}

        {step.type === 'message' && (
          <Textarea label="Message" fullWidth rows={4} maxLength={1000} showCount placeholder="Hi, how can we help you today?" value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
        )}

        {step.type === 'question' && (
          <>
            <Textarea label="Question" fullWidth rows={3} maxLength={1000} showCount placeholder="What’s your account number?" value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
            <SaveToField data={step.data} types={['text', 'number', 'date', 'url']} canSkip setData={setData} />
          </>
        )}

        {step.type === 'buttons' && <ButtonsEditor step={step} onChange={onChange} onRemoveOut={onRemoveOut} setData={setData} />}
        {step.type === 'condition' && <ConditionEditor step={step} onChange={onChange} />}

        {step.type === 'assign' && (
          <>
            <AgentPicker label="Assign the chat to" value={step.data.agents ?? []} onChange={(ids) => setData({ agents: ids, mode: routeFor(ids) })} />
            {/* PRD §7: assignment respects the inbox's per-agent limit */}
            <p className="fb-help">Hiver assigns chats to members in round-robin order, skipping anyone who’s reached their chat limit. Adjust chat limits in Chat-Support<span className="fb-crumb-sep">›</span>Auto Assignment.</p>
          </>
        )}

        {step.type === 'aiAgent' && (
          <>
            <Section label="If the AI agent hands over">
              <RadioGroup className="fb-radio-spaced" name={`handover-${step.id}`} value={step.data.mode === 'unassigned' ? 'unassigned' : 'agents'} onChange={(v) => {
                if (v === 'unassigned') { setData({ mode: 'unassigned' }); return }
                // Assigning starts with every agent picked; the admin removes anyone who shouldn't get these chats.
                const ids = (step.data.agents ?? []).length ? step.data.agents! : agents.map((a) => a.id)
                setData({ agents: ids, mode: routeFor(ids) })
              }}>
                <Radio value="agents" label="Assign to members" />
                <Radio value="unassigned" label="Move to Unassigned queue" />
              </RadioGroup>
            </Section>
            {step.data.mode !== 'unassigned' && <AgentPicker label="Assign the chat to" value={step.data.agents ?? []} onChange={(ids) => setData({ agents: ids, mode: routeFor(ids) })} />}
            {step.data.mode !== 'unassigned' && <p className="fb-help">Hiver skips members who’ve reached their chat limit. Adjust chat limits in Chat-Support<span className="fb-crumb-sep">›</span>Auto Assignment.</p>}
          </>
        )}

        {step.type === 'end' && (
          <>
            <Textarea label="Closing message (optional)" fullWidth rows={3} maxLength={1000} showCount value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
          </>
        )}
      </div>

    </aside>
  )
}

function Section({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="fb-section">
      <div className="fb-section__label">{label}{hint && <span className="fb-section__hint">{hint}</span>}</div>
      {children}
    </div>
  )
}

// ---------- Buttons ----------

function ButtonsEditor({ step, onChange, onRemoveOut, setData }: { step: Step; onChange: Props['onChange']; onRemoveOut: (id: string) => void; setData: (p: Partial<StepData>) => void }) {
  const opts = step.outs.filter((o) => !o.fallback)
  const setLabel = (id: string, label: string) => onChange((s) => ({ ...s, outs: s.outs.map((o) => (o.id === id ? { ...o, label } : o)) }))
  const add = (label: string) => {
    const id = uid('o')
    onChange((s) => {
      const list = s.outs.filter((o) => !o.fallback)
      const fb = s.outs.filter((o) => o.fallback)
      return { ...s, outs: [...list, { id, label, to: null }, ...fb] }
    })
    // Keep typing in the new button's own field.
    requestAnimationFrame(() => { const el = document.querySelector<HTMLInputElement>(`[data-option="${id}"] input`); el?.focus(); el?.setSelectionRange(el.value.length, el.value.length) })
  }
  // The empty row only animates when it appears after typing, not when the panel first opens.
  const firstEmptyKey = useRef(`new-${opts.length}`)
  // Drag a card by its handle to reorder (dnd-kit); the canvas and the widget follow the new order. "Anything else" stays last.
  const move = (from: number, to: number) => onChange((s) => {
    const list = s.outs.filter((o) => !o.fallback)
    const fb = s.outs.filter((o) => o.fallback)
    const [it] = list.splice(from, 1)
    list.splice(to, 0, it)
    return { ...s, outs: [...list, ...fb] }
  })

  return (
    <>
      <Textarea label="Question" fullWidth rows={3} maxLength={500} placeholder="What can we help you with?" value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
      {/* Figma 30:1175: a row per button (handle, field, delete), then an empty row to type the next one. */}
      <Section label="Buttons">
        <div className="fb-options fb-options--list">
          <SortableList ids={opts.map((o) => o.id)} onMove={move} className="fb-options__rows">
            {opts.map((o, i) => (
              <SortableRow key={o.id} id={o.id} label={`Button ${i + 1}, drag to reorder`} className="fb-option">
                {/* The character count sits inside the field; on hover it turns into Delete (when the step has more than 2 buttons). */}
                <Input
                  fullWidth value={o.label} placeholder={`Button ${i + 1}`} maxLength={40} onChange={(e) => setLabel(o.id, e.target.value)}
                  onBlur={() => { if (!o.label.trim()) setLabel(o.id, `Button ${i + 1}`) }}
                  suffix={(
                    <span className={`fb-opt-suffix${opts.length > 2 ? ' can-delete' : ''}`}>
                      <span className="fb-opt-suffix__count">{o.label.length}/40</span>
                      {opts.length > 2 && (
                        <button type="button" className="fb-opt-suffix__delete" aria-label={`Delete button ${i + 1}`} title={o.to ? 'Delete button (its branch stays on the canvas)' : 'Delete button'} onClick={() => onRemoveOut(o.id)}>
                          <Icon name="delete" size={16} />
                        </button>
                      )}
                    </span>
                  )}
                />
              </SortableRow>
            ))}
          </SortableList>
          {/* Typing here adds a button (up to 8); it isn't a button until it has text, so it never blocks Save. */}
          {opts.length < 8 && (
            <div key={`new-${opts.length}`} className={`fb-option fb-option--new${`new-${opts.length}` !== firstEmptyKey.current ? ' is-entering' : ''}`}>
              <span className="fb-option__handle is-idle" aria-hidden="true"><Icon name="drag" size={16} /></span>
              <Input fullWidth value="" placeholder="Enter a value here" maxLength={40} suffix={<span className="fb-opt-suffix"><span className="fb-opt-suffix__count">0/40</span></span>} aria-label="New button" onChange={(e) => { if (e.target.value.trim()) add(e.target.value) }} />
            </div>
          )}
        </div>
      </Section>
      <SaveToField data={step.data} types={['text', 'dropdown', 'yesno']} buttons={opts.map((o) => o.label)} setData={setData} />
    </>
  )
}

// ---------- Condition ----------

/** Condition (If / Else if / Else): each branch is a list of checks on custom fields; the first branch that holds wins,
 *  otherwise Else. Branches line up with the step's outputs, Else being the last. */
function ConditionEditor({ step, onChange }: { step: Step; onChange: Props['onChange'] }) {
  const d = step.data
  const branches = branchesOf(d)
  // Checks on Contact or Account fields: users with no record, or no value, can't match them, so they follow Else.
  const readsCustomer = branches.some((b) => b.rules.some((x) => fieldById(x.field)?.level))
  // Writes branches back: the If into field/op/value/more/match, the rest into elseIfs.
  const setBranches = (next: Branch[]) => onChange((s) => ({ ...s, data: { ...s.data, ...fromRules(next[0].rules), match: next[0].match, elseIfs: next.slice(1) } }))
  const setRules = (bi: number, rules: Rule[]) => setBranches(branches.map((b, i) => (i === bi ? { ...b, rules } : b)))
  const addElseIf = () => onChange((s) => {
    const outs = [...s.outs]
    outs.splice(outs.length - 1, 0, { id: uid('o'), label: 'Else if', to: null })
    return { ...s, outs, data: { ...s.data, elseIfs: [...(s.data.elseIfs ?? []), { id: uid('b'), rules: [{ id: uid('r') }], match: 'all' }] } }
  })
  const removeElseIf = (k: number) => onChange((s) => ({
    ...s, outs: s.outs.filter((_, i) => i !== k + 1),
    data: { ...s.data, elseIfs: (s.data.elseIfs ?? []).filter((_, i) => i !== k) },
  }))
  // Dropdown values already picked by another check on the same field and comparison, so each shows up only once.
  const usedValues = (r: Rule) => new Set(branches.flatMap((b) => b.rules)
    .filter((x) => x !== r && x.field && x.field === r.field && (x.op ?? 'is') === (r.op ?? 'is') && x.value)
    .map((x) => x.value!))
  // Dropdown and Yes/No fields whose every value is already checked ("is") by other conditions: nothing left to pick, so they're left out of the field list.
  const usedUp = (r?: Rule) => new Set(conditionFields()
    .filter((f) => f.options?.length && f.options.every((o) => branches.some((b) => b.rules.some((x) => x !== r && x.field === f.id && (x.op ?? 'is') === 'is' && x.value === o))))
    .map((f) => f.id))
  // Copies a condition just below itself. A Dropdown or Yes/No "is" value is already taken by the original, so the copy starts without one.
  const duplicateRule = (bi: number, n: number) => {
    const r = branches[bi].rules[n]
    const f = fieldById(r.field)
    const copy: Rule = { ...r, id: uid('r'), value: f?.options && (r.op ?? 'is') === 'is' ? '' : r.value }
    const rules = [...branches[bi].rules]
    rules.splice(n + 1, 0, copy)
    setRules(bi, rules)
  }
  const branchEditor = (b: Branch, bi: number) => (
    <>
      {b.rules.map((r, n) => (
        <Fragment key={r.id ?? n}>
          {n > 0 && (
            <Tabs
              className="fb-cond__join-tabs"
              variant="filled"
              aria-label="Match conditions"
              value={b.match === 'any' ? 'any' : 'all'}
              tabs={[{ value: 'all', label: 'AND' }, { value: 'any', label: 'OR' }]}
              onChange={(m) => setBranches(branches.map((x, i) => (i === bi ? { ...x, match: m as 'all' | 'any' } : x)))}
            />
          )}
          <RuleBox rule={r} canRemove={b.rules.length > 1} used={usedValues(r)} usedUp={usedUp(r)}
            onDuplicate={b.rules.length < MAX_RULES ? () => duplicateRule(bi, n) : undefined}
            // An "is" check on a Dropdown or Yes/No field whose values are all taken: a copy would have nothing left to pick.
            duplicateDisabled={(r.op ?? 'is') === 'is' && !!r.field && usedUp().has(r.field)}
            onChange={(p) => setRules(bi, b.rules.map((x, i) => (i === n ? { ...x, ...p } : x)))}
            onRemove={() => setRules(bi, b.rules.filter((_, i) => i !== n))} />
        </Fragment>
      ))}
      {b.rules.length < MAX_RULES && (
        <Button variant="secondary" size="sm" iconLeft={<Icon name="add" size={16} />} onClick={() => setRules(bi, [...b.rules, { id: uid('r') }])}>Add condition</Button>
      )}
    </>
  )
  return (
    <div className="fb-cond">
      <section className="fb-cond__sec">
        <h3 className="fb-cond__title">If</h3>
        {branchEditor(branches[0], 0)}
      </section>
      {branches.slice(1).map((b, k) => (
        <section key={b.id} className="fb-cond__sec">
          <div className="fb-cond__head">
            <h3 className="fb-cond__title">Else if</h3>
            <Button variant="ghost" size="sm" iconOnly aria-label="Remove this Else if" title="Remove" onClick={() => removeElseIf(k)}><Icon name="delete" size={16} /></Button>
          </div>
          {branchEditor(b, k + 1)}
        </section>
      ))}
      {branches.length < 6 && (
        <section className="fb-cond__sec">
          <h3 className="fb-cond__title is-muted">Else if</h3>
          <Button variant="secondary" size="sm" iconLeft={<Icon name="add" size={16} />} onClick={addElseIf}>Add condition</Button>
        </section>
      )}
      <section className="fb-cond__sec">
        <h3 className="fb-cond__title is-muted">Else</h3>
        {readsCustomer && <p className="fb-help">Users with no contact or account record, or no value for the field, also go here.</p>}
      </section>
    </div>
  )
}

/** Account and Contact fields are marked only when another field has the same name: an icon at the far right, with a tooltip. */
const LEVEL_MARK = { contact: { icon: 'contact', tip: 'Contact field' }, account: { icon: 'account2', tip: 'Account field' } } as const
const fieldOption = (c: CustomField): DropdownOption => ({
  value: c.id, label: c.label, icon: fieldTypeIcon[c.type],
  end: c.level && hasNamesake(c)
    ? <Tooltip portal placement="left" content={LEVEL_MARK[c.level].tip}><span className="fb-level-mark" aria-label={LEVEL_MARK[c.level].tip}><Icon name={LEVEL_MARK[c.level].icon} size={14} /></span></Tooltip>
    : undefined,
})

/** Shown on a disabled Duplicate: every value of the field is already checked. */
const DUPLICATE_OFF_TIP = 'All values of this field are already used'

/** One check, in a grey box: the field, how it's compared, and the value. */
function RuleBox({ rule: r, canRemove, used, usedUp, onChange, onRemove, onDuplicate, duplicateDisabled }: { rule: Rule; canRemove: boolean; used?: Set<string>; usedUp?: Set<string>; onDuplicate?: () => void; duplicateDisabled?: boolean; onChange: (p: Partial<Rule>) => void; onRemove: () => void }) {
  const f = fieldById(r.field)
  return (
    <div className="fb-cond__box">
      <div className="fb-cond__box-head">
        <span className="fb-cond__box-label">Condition</span>
        <div className="fb-cond__box-actions">
          {onDuplicate && (duplicateDisabled
            ? <Tooltip portal placement="left" content={DUPLICATE_OFF_TIP}><span className="fb-cond__off"><Button variant="ghost" size="xs" iconOnly aria-label="Duplicate condition" disabled><Icon name="duplicate" size={14} /></Button></span></Tooltip>
            : <Tooltip portal placement="left" content="Duplicate condition"><Button variant="ghost" size="xs" iconOnly aria-label="Duplicate condition" onClick={onDuplicate}><Icon name="duplicate" size={14} /></Button></Tooltip>)}
          {canRemove && <Button variant="ghost" size="xs" iconOnly aria-label="Delete condition" title="Delete" onClick={onRemove}><Icon name="delete" size={14} /></Button>}
        </div>
      </div>
      <SelectField
        placeholder="Pick a field" value={r.field}
        options={conditionFields().filter((c) => c.id === r.field || !usedUp?.has(c.id)).map(fieldOption)}
        valueLabel={f ? fieldLabel(f) : undefined} autoFocusSearch
        onChange={(field) => { const nf = fieldById(field)!; onChange({ field, op: operatorsFor[nf.type][0], value: '' }) }}
        searchable searchPlaceholder="Search fields"
      />
      {/* Yes or No fields hold one of three states, so one dropdown picks the state outright. */}
      {f?.type === 'yesno' && (
        <SelectField
          placeholder="Pick a value"
          value={r.op === 'isNotSet' ? 'empty' : r.op === 'is' && r.value ? r.value : undefined}
          options={[
            ...f.options!.filter((o) => o === r.value || !used?.has(o)).map((o) => ({ value: o, label: `Is ${o}` })),
            { value: 'empty', label: 'Is empty' },
          ]}
          onChange={(v) => onChange(v === 'empty' ? { op: 'isNotSet', value: '' } : { op: 'is', value: v })}
        />
      )}
      {/* How it's compared and the value share one line, so a check takes two rows instead of three */}
      {f && f.type !== 'yesno' && (
        <div className="fb-cond__pair">
          <SelectField value={r.op} options={operatorsFor[f.type].map((o) => ({ value: o, label: operatorLabel[o][0].toUpperCase() + operatorLabel[o].slice(1) }))} onChange={(op) => onChange({ op: op as Operator })} />
          {/* "Is known" and "Is not known" need no value: the field stays in place, switched off. */}
          {!needsValue(r.op) ? (
            <Input size="md" fullWidth disabled aria-label="Value" placeholder={f.type === 'dropdown' ? 'Pick a value' : 'Value'} value=""
              suffix={f.type === 'dropdown' ? <Icon name="chevrondown" size={16} /> : undefined} />
          ) : f.type === 'dropdown' ? (
            <SelectField placeholder="Pick a value" value={r.value} options={f.options!.filter((o) => o === r.value || !used?.has(o)).map((o) => ({ value: o, label: o }))} onChange={(value) => onChange({ value })} />
          ) : (
            <Input
              size="md" fullWidth type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} aria-label="Value"
              prefix={f.id === 'mrr' ? '$' : undefined} placeholder={f.type === 'number' ? '1000' : f.type === 'url' ? 'https://' : 'Value'}
              value={r.value ?? ''} onChange={(e) => onChange({ value: e.target.value })}
            />
          )}
        </div>
      )}
    </div>
  )
}

// ---------- Shared fields ----------

/** Where a Buttons or Question answer goes: a conversation field, or a Contact field (a warning shows on Yes or No ones).
 *  A value the contact already has is kept unless the admin chooses to replace it. */
function SaveToField({ data, types, canSkip, buttons, setData }: { data: StepData; types: FieldType[]; /** Question only: offer "skip when known". */ canSkip?: boolean; /** Buttons only: the button labels, so fields that can't hold them are hidden. */ buttons?: string[]; setData: (p: Partial<StepData>) => void }) {
  useCustomFields()
  const [creating, setCreating] = useState<HTMLElement | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const value = data.saveTo
  // Matching conversation fields, then Contact fields (marked), plus the current field so it never disappears.
  // Account fields are never offered.
  // With buttons, a Yes or No field shows only when the buttons are exactly Yes and No,
  // and a Dropdown field only when every button is one of its options.
  const labels = (buttons ?? []).map((b) => b.trim().toLowerCase()).filter(Boolean)
  const fits = (c: CustomField) => {
    if (!buttons || (c.type !== 'dropdown' && c.type !== 'yesno')) return true
    const opts = (c.options ?? []).map((o) => o.toLowerCase())
    if (!labels.length || !labels.every((l) => opts.includes(l))) return false
    return c.type === 'dropdown' || opts.every((o) => labels.includes(o))
  }
  const list = [...activeFields(), ...customerFields.filter(flowWritable)].filter((c) => (types.includes(c.type) && fits(c)) || c.id === value)
  const current = fieldById(value)
  const level = current?.level
  const pick = (v: string) => {
    const f = fieldById(v)
    // Overwrite rules only apply to Contact and Account fields.
    setData({ saveTo: v, ...(f?.level ? {} : { overwrite: undefined, skipIfKnown: undefined }) })
  }
  const open = () => setCreating(anchor.current?.closest<HTMLElement>('.fb-panel') ?? document.body)
  // Ticking the box shows the field picker; unticking stops saving and clears the field's settings.
  const [ticked, setTicked] = useState(!!value)
  const saving = ticked || !!value
  const toggle = (on: boolean) => { setTicked(on); if (!on) setData({ saveTo: undefined, overwrite: undefined, skipIfKnown: undefined }) }
  return (
    <div className="fb-section fb-save">
      <Checkbox label="Save the answer to a custom field" checked={saving} onChange={(e) => toggle(e.target.checked)} />
      {saving && <>
      <SelectField
        placeholder="Select a custom field" value={value}
        options={list.map((c) => ({ ...saveOption(c), iconBackground: true }))}
        searchable searchPlaceholder="Search custom fields"
        onChange={pick}
        footer={(close) => (
          <ListItem compact label="Create a new custom field" leading={<ListIcon name="add" background />} onClick={() => { close(); open() }} />
        )}
      />
      {/* Settings that only apply when saving to a Contact field, grouped in their own box. */}
      {level && <p className="fb-help fb-save-help">Saved only when the user has a contact record.</p>}
      {level && (
        <div className="fb-save-rules">
          {/* Yes or No fields (VIP, Strategic) are usually set by the team, not the user. */}
          {current?.type === 'yesno' && (
            <div className="fb-issue is-warning"><Icon name="alerttriangle" size={14} /><span>Fields like this are usually decided by your team. Check that users should set this themselves.</span></div>
          )}
          <RadioGroup name={`overwrite-${value}`} label="If this field already has a value" value={data.overwrite ? 'replace' : 'keep'} onChange={(v) => setData({ overwrite: v === 'replace' || undefined })}>
            <Radio value="keep" label="Keep the current value" />
            <Radio value="replace" label="Replace with the new answer" />
          </RadioGroup>
          {canSkip && <Checkbox label="Skip this question when the field already has a value" checked={!!data.skipIfKnown} onChange={(e) => setData({ skipIfKnown: e.target.checked || undefined })} />}
        </div>
      )}
      </>}
      {/* A field made here also lands in Chat-Support › Custom fields; this step then saves into it. */}
      <div ref={anchor} hidden />
      {creating && (
        <CustomFieldSheet
          container={creating}
          onClose={() => setCreating(null)} onCreated={(f) => { setCreating(null); pick(f.id) }}
        />
      )}
    </div>
  )
}

/** In "Save the answer", Contact fields always carry their mark: saving there changes the user's record. */
const saveOption = (c: CustomField): DropdownOption => ({
  value: c.id, label: c.label, icon: fieldTypeIcon[c.type],
  end: c.level
    ? <Tooltip portal placement="left" content={LEVEL_MARK[c.level].tip}><span className="fb-level-mark" aria-label={LEVEL_MARK[c.level].tip}><Icon name={LEVEL_MARK[c.level].icon} size={14} /></span></Tooltip>
    : undefined,
})

export function SelectField({ label, placeholder, value, options, onChange, searchable, searchPlaceholder, autoFocusSearch, footer, valueLabel }: { label?: string; placeholder?: string; value?: string; options: DropdownOption[]; onChange: (v: string) => void; searchable?: boolean; searchPlaceholder?: string; autoFocusSearch?: boolean; /** Text in the closed field, when it should say more than the option's label. */ valueLabel?: string; /** A row pinned under the list (it doesn't scroll); called with a close() for the menu. */ footer?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const searchRef = useFocusSearch(open && !!searchable)
  const current = options.find((o) => o.value === value)
  return (
    <div ref={ref} className="fb-select">
      <Input
        label={label} fullWidth readOnly value={current ? valueLabel ?? current.label : ''} placeholder={placeholder}
        prefix={current?.icon ? <Icon name={current.icon} size={14} /> : undefined}
        suffix={<Icon name="chevrondown" size={16} />}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); setOpen(true) } }}
      />
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={ref} matchAnchorWidth className="fb-select-pop">
        <div ref={searchRef} style={{ display: 'contents' }}>
        {footer ? (
          <div className="fb-dd">
            <Dropdown options={options} value={value} searchable={searchable} searchPlaceholder={searchPlaceholder} autoFocusSearch={autoFocusSearch} onChange={(v) => { onChange(v as string); setOpen(false) }} />
            <div className="fb-dd__footer">{footer(() => setOpen(false))}</div>
          </div>
        ) : <Dropdown options={options} value={value} searchable={searchable} searchPlaceholder={searchPlaceholder} autoFocusSearch={autoFocusSearch} onChange={(v) => { onChange(v as string); setOpen(false) }} />}
        </div>
      </Popover>
    </div>
  )
}

const ALL = '__all'

/** Agents as a dropdown field: "All members in this Shared Inbox" when everyone is picked, otherwise as many name chips as fit the field's width, then "+X more". */
function AgentPicker({ label, value, onChange }: { label: string; value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const picked = agents.filter((a) => value.includes(a.id))
  const all = picked.length === agents.length
  const options = [
    { value: ALL, label: 'All members in this Shared Inbox' },
    ...agents.map((a) => ({ value: a.id, label: a.name })),
  ]
  // Ticking "All members in this Shared Inbox" picks everyone; unticking it clears the list.
  const change = (next: string[]) => {
    const hadAll = all
    const wantsAll = next.includes(ALL)
    const ids = next.filter((v) => v !== ALL)
    if (wantsAll && !hadAll) onChange(agents.map((a) => a.id))
    else if (!wantsAll && hadAll && ids.length === agents.length) onChange([])
    else onChange(ids)
  }
  // How many chips fit: every chip is drawn once, hidden, to measure it; re-counted when the field resizes.
  const measure = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(picked.length)
  const pickedKey = picked.map((a) => a.id).join()
  useLayoutEffect(() => {
    const box = ref.current?.querySelector<HTMLElement>('.hot-field__box')
    const m = measure.current
    if (!box || !m) return
    const fit = () => {
      const cs = getComputedStyle(box)
      const affixes = box.querySelectorAll<HTMLElement>(':scope > .hot-field__affix')
      const suffix = affixes[affixes.length - 1]?.offsetWidth ?? 0
      const boxGap = parseFloat(cs.columnGap) || 0
      const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - suffix - boxGap * 2
      const chipGap = parseFloat(getComputedStyle(m).columnGap) || 0
      const widths = [...m.children].map((c) => (c as HTMLElement).offsetWidth)
      const more = widths.pop() ?? 0
      let n = widths.length
      const width = (k: number) => widths.slice(0, k).reduce((a, w) => a + w + chipGap, 0) + (k < widths.length ? more : -chipGap)
      while (n > 1 && width(n) > room) n--
      setShown(n)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  }, [pickedKey])
  const chip = (a: (typeof agents)[number]) => <Tag key={a.id}>{a.name}</Tag>
  const chips = !all && picked.length > 0 && (
    <span className="fb-agents__chips">
      {picked.slice(0, shown).map(chip)}
      {picked.length > shown && <Tag>+{picked.length - shown} more</Tag>}
    </span>
  )
  const searchRef = useFocusSearch(open)
  return (
    <div ref={ref} className="fb-select fb-agents">
      <Input
        label={label} fullWidth readOnly
        value={all ? 'All members in this Shared Inbox' : ''} placeholder={picked.length ? '' : 'Choose agents'}
        prefix={chips || undefined}
        suffix={<Icon name="chevrondown" size={16} />}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); setOpen(true) } }}
      />
      {!all && <span ref={measure} className="fb-agents__chips fb-agents__measure" aria-hidden="true">{picked.map(chip)}<Tag>+{picked.length} more</Tag></span>}
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={ref} matchAnchorWidth className="fb-select-pop">
        <div ref={searchRef} style={{ display: 'contents' }}>
          <Dropdown variant="checkbox" searchable searchPlaceholder="Search agents" options={options} value={all ? [ALL, ...value] : value} onChange={(v) => change(v as string[])} />
        </div>
      </Popover>
    </div>
  )
}
