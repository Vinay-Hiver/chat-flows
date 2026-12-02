// The right panel for the selected step. Every change applies straight away (no Save/Cancel inside the panel).
import { Fragment, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/Icon'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Textarea } from '../../components/Textarea'
import { Switch } from '../../components/Switch'
import { Popover } from '../../components/Popover'
import { Dropdown } from '../../components/Dropdown'
import type { DropdownOption } from '../../components/Dropdown/Dropdown'
import { Radio, RadioGroup } from '../../components/Radio'
import { Tag } from '../../components/Tag'
import { Tooltip } from '../../components/Tooltip'
import { CustomFieldSheet } from './CustomFieldForm'
import { SortableList, SortableRow } from './Sortable'
import { activeFields, agents, agentById, describeCondition, fieldById, fieldTypeIcon, fieldTypeLabel, fromRules, MAX_RULES, needsValue, operatorLabel, operatorsFor, rulesOf, stepMeta, uid, useCustomFields } from './model'
import type { Issue, Operator, RouteMode, Rule, Step, StepData } from './model'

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
}

export function Inspector({ step, issues, onChange, onRemoveOut, onDelete, onDuplicate, onClose, onTestFrom }: Props) {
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
          {step.type !== 'start' && (<>
            {onDuplicate && <Tooltip content="Duplicate (⌘D)" placement="bottom" portal><Button variant="ghost" size="sm" iconOnly aria-label="Duplicate step" onClick={onDuplicate}><Icon name="emailtemplates" size={16} /></Button></Tooltip>}
            <Tooltip content="Delete step" placement="bottom" portal><Button variant="ghost" size="sm" iconOnly aria-label="Delete step" onClick={onDelete}><Icon name="delete" size={16} /></Button></Tooltip>
          </>)}
          <Tooltip content="Close" placement="bottom" portal><Button variant="ghost" size="sm" iconOnly aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></Button></Tooltip>
        </div>
      </header>

      <div className="fb-panel__body fb-scrollable">
        {(errors.length > 0 || warnings.length > 0) && (
          <div className="fb-issues-inline">
            {errors.map((i, n) => <div key={`e${n}`} className="fb-issue is-error"><Icon name="erroricon" size={14} /><span>{i.message}</span></div>)}
            {warnings.map((i, n) => <div key={`w${n}`} className="fb-issue is-warning"><Icon name="alerttriangle" size={14} /><span>{i.message}</span></div>)}
          </div>
        )}

        {step.type === 'message' && (
          <Textarea label="Message" fullWidth rows={4} maxLength={1000} showCount placeholder="Hi, how can we help you today?" value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
        )}

        {step.type === 'question' && (
          <>
            <Textarea label="Question" fullWidth rows={3} maxLength={1000} showCount placeholder="What’s your account number?" value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
            <SaveToField value={step.data.saveTo} types={['text', 'number', 'date']} onChange={(saveTo) => setData({ saveTo })} />
          </>
        )}

        {step.type === 'buttons' && <ButtonsEditor step={step} onChange={onChange} onRemoveOut={onRemoveOut} setData={setData} />}
        {step.type === 'condition' && <ConditionEditor data={step.data} setData={setData} />}

        {step.type === 'assign' && (
          <>
            <Section label="Send the chat to">
              <RadioGroup name={`mode-${step.id}`} value={step.data.mode} onChange={(v) => setData({ mode: v as RouteMode, agents: v === 'one' ? (step.data.agents ?? []).slice(0, 1) : step.data.agents })}>
                <Radio value="roundRobin" label="Round robin among agents I pick" />
                <Radio value="one" label="One agent" />
              </RadioGroup>
            </Section>
            <AgentPicker multi={step.data.mode !== 'one'} value={step.data.agents ?? []} onChange={(ids) => setData({ agents: ids })} />
          </>
        )}

        {step.type === 'aiAgent' && (
          <>
            <Section label="If the AI agent hands over, send the chat to">
              <RadioGroup name={`handover-${step.id}`} value={step.data.mode} onChange={(v) => setData({ mode: v as RouteMode, agents: v === 'one' ? (step.data.agents ?? []).slice(0, 1) : step.data.agents })}>
                <Radio value="roundRobin" label="Round robin among agents I pick" />
                <Radio value="one" label="One agent" />
                <Radio value="unassigned" label="The unassigned queue" />
              </RadioGroup>
            </Section>
            {step.data.mode !== 'unassigned' && <AgentPicker multi={step.data.mode !== 'one'} value={step.data.agents ?? []} onChange={(ids) => setData({ agents: ids })} />}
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
  const saveField = fieldById(step.data.saveTo)
  const typing = step.data.allowTyping !== false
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
      <Textarea label="Question" fullWidth rows={2} maxLength={500} placeholder="What can we help you with?" value={step.data.text ?? ''} onChange={(e) => setData({ text: e.target.value })} />
      {/* Figma 30:1175: a row per button (handle, field, delete), then an empty row to type the next one. */}
      <Section label="Buttons">
        <div className="fb-options fb-options--list">
          <SortableList ids={opts.map((o) => o.id)} onMove={move} className="fb-options__rows">
            {opts.map((o, i) => (
              <SortableRow key={o.id} id={o.id} label={`Button ${i + 1}, drag to reorder`} className="fb-option">
                {/* The character count sits inside the field; on hover it turns into Delete (when the step has more than 2 buttons). */}
                <Input
                  fullWidth value={o.label} placeholder="Button label" maxLength={40} error={!o.label.trim()} onChange={(e) => setLabel(o.id, e.target.value)}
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
        {saveField?.type === 'dropdown' && (
          <div className="fb-suggest">
            <span>Use the options of {saveField.label}:</span>
            <Button variant="secondary" size="xs" onClick={() => onChange((s) => {
              const fb = s.outs.filter((o) => o.fallback)
              const current = s.outs.filter((o) => !o.fallback)
              const outs = saveField.options!.slice(0, 8).map((label, i) => ({ ...(current[i] ?? { id: uid('o'), to: null }), label }))
              const dropped = current.slice(outs.length).filter((o) => o.to)
              return dropped.length ? s : { ...s, outs: [...outs, ...fb] }
            })}>Fill buttons</Button>
          </div>
        )}
      </Section>
      {/* Like Intercom's "Let customer type": off keeps the visitor to the buttons. */}
      <Switch label="Let visitor type" checked={typing} onChange={(e) => setData({ allowTyping: e.target.checked })} />
      {/* One of the buttons can take typed replies that match no button; otherwise the buttons are shown again (PRD §8). */}
      {typing && <SelectField
        label="If a typed reply matches no button"
        value={opts.some((o) => o.id === step.data.catchAll) ? step.data.catchAll : 'none'}
        options={[{ value: 'none', label: 'Show the buttons again' }, ...opts.map((o) => ({ value: o.id, label: `Treat it as “${o.label.trim() || 'Untitled'}”` }))]}
        onChange={(v) => setData({ catchAll: v === 'none' ? undefined : v })}
      />}
      <SaveToField value={step.data.saveTo} types={['dropdown', 'text']} onChange={(saveTo) => setData({ saveTo })} />
    </>
  )
}

// ---------- Condition ----------

function ConditionEditor({ data, setData }: { data: StepData; setData: (p: Partial<StepData>) => void }) {
  const rules = rulesOf(data)
  const any = data.match === 'any'
  const setRules = (next: Rule[]) => setData(fromRules(next))
  const setRule = (n: number, p: Partial<Rule>) => setRules(rules.map((r, i) => (i === n ? { ...r, ...p } : r)))
  return (
    <>
      {rules.length > 1 && (
        <Section label="True when">
          <RadioGroup name="match" value={any ? 'any' : 'all'} onChange={(v) => setData({ match: v as 'all' | 'any' })}>
            <Radio value="all" label="All of these conditions are met" />
            <Radio value="any" label="Any one of these is met" />
          </RadioGroup>
        </Section>
      )}
      <div className="fb-rule-list">
        {rules.map((r, n) => {
          const f = fieldById(r.field)
          return (
            <Fragment key={r.id ?? n}>
              {n > 0 && <span className="fb-rule-join">{any ? 'or' : 'and'}</span>}
              <div className="fb-rule-edit">
                {rules.length > 1 && (
                  <div className="fb-rule-edit__head">
                    <span>Condition {n + 1}</span>
                    <Button variant="ghost" size="xs" iconOnly aria-label={`Remove condition ${n + 1}`} title="Remove" onClick={() => setRules(rules.filter((_, i) => i !== n))}><Icon name="close" size={14} /></Button>
                  </div>
                )}
                <SelectField
                  label="Field" placeholder="Pick a field" value={r.field}
                  options={activeFields().map((c) => ({ value: c.id, label: c.label, description: `${fieldTypeLabel[c.type]} · ${c.scope} field`, icon: fieldTypeIcon[c.type] }))}
                  onChange={(field) => { const nf = fieldById(field)!; setRule(n, { field, op: operatorsFor[nf.type][0], value: '' }) }}
                  searchable
                />
                {f && <SelectField label="Condition" value={r.op} options={operatorsFor[f.type].map((o) => ({ value: o, label: operatorLabel[o] }))} onChange={(op) => setRule(n, { op: op as Operator })} />}
                {f && needsValue(r.op) && (
                  f.type === 'dropdown' ? (
                    <SelectField label="Value" placeholder="Pick a value" value={r.value} options={f.options!.map((o) => ({ value: o, label: o }))} onChange={(value) => setRule(n, { value })} />
                  ) : (
                    <Input
                      label="Value" size="md" fullWidth type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                      prefix={f.id === 'mrr' ? '$' : undefined} placeholder={f.type === 'number' ? '1000' : 'Value'}
                      value={r.value ?? ''} onChange={(e) => setRule(n, { value: e.target.value })}
                    />
                  )
                )}
              </div>
            </Fragment>
          )
        })}
      </div>
      {rules.length < MAX_RULES && (
        <Button variant="ghost" size="sm" iconLeft={<Icon name="add" size={16} />} onClick={() => setRules([...rules, { id: uid('r') }])}>Add condition</Button>
      )}
    </>
  )
}

// ---------- Shared fields ----------

function SaveToField({ value, types, onChange }: { value?: string; types: ('dropdown' | 'text' | 'number' | 'date')[]; onChange: (v: string | undefined) => void }) {
  useCustomFields()
  const [creating, setCreating] = useState<HTMLElement | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  // Keep the chosen field listed even when it's another type (the side sheet offers all four).
  const list = activeFields().filter((c) => types.includes(c.type) || c.id === value)
  return (
    <Section label="Save the answer to">
      <SelectField
        placeholder="Don’t save" value={value ?? 'none'}
        options={[
          { value: 'none', label: 'Don’t save', icon: 'close' },
          ...list.map((c) => ({ value: c.id, label: c.label, description: `${fieldTypeLabel[c.type]} · ${c.scope} field`, icon: fieldTypeIcon[c.type] })),
          { value: '__new', label: 'Create a new field', icon: 'add' },
        ]}
        onChange={(v) => { if (v === '__new') setCreating(anchor.current?.closest<HTMLElement>('.fb-panel') ?? document.body); else onChange(v === 'none' ? undefined : v) }}
      />
      {/* A field made here also lands in Chat-Support › Custom fields; this step then saves into it. */}
      <div ref={anchor} hidden />
      {creating && <CustomFieldSheet container={creating} onClose={() => setCreating(null)} onCreated={(f) => { setCreating(null); onChange(f.id) }} />}
    </Section>
  )
}

export function SelectField({ label, placeholder, value, options, onChange, searchable }: { label?: string; placeholder?: string; value?: string; options: DropdownOption[]; onChange: (v: string) => void; searchable?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.value === value)
  return (
    <div ref={ref} className="fb-select">
      <Input
        label={label} fullWidth readOnly value={current?.label ?? ''} placeholder={placeholder}
        prefix={current?.icon ? <Icon name={current.icon} size={14} /> : undefined}
        suffix={<Icon name="chevrondown" size={16} />}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); setOpen(true) } }}
      />
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={ref} matchAnchorWidth>
        <Dropdown options={options} value={value} searchable={searchable} onChange={(v) => { onChange(v as string); setOpen(false) }} />
      </Popover>
    </div>
  )
}

function AgentPicker({ multi, value, onChange }: { multi: boolean; value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const picked = value.map(agentById).filter(Boolean)
  const options = agents.map((a) => ({ value: a.id, label: a.name, color: a.color, showStatus: true, status: a.online ? 'online' as const : 'offline' as const, description: a.online ? 'Available' : 'Away' }))
  return (
    <Section label={multi ? 'Agents in the round robin' : 'Agent'}>
      <div ref={ref}>
        <Button variant="secondary" size="sm" iconLeft={<Icon name={multi ? 'team' : 'user'} size={16} />} onClick={() => setOpen((o) => !o)}>
          {multi ? 'Choose agents' : picked[0] ? 'Change agent' : 'Choose agent'}
        </Button>
      </div>
      {picked.length > 0 && (
        <div className="fb-tags">
          {picked.map((a) => <Tag key={a!.id} onRemove={() => onChange(value.filter((x) => x !== a!.id))} removeLabel={`Remove ${a!.name}`}>{a!.name}</Tag>)}
        </div>
      )}
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={ref}>
        {multi ? (
          <Dropdown variant="checkbox" searchable options={options} value={value} onChange={(v) => onChange(v as string[])} />
        ) : (
          <Dropdown variant="avatar" searchable options={options} value={value[0]} onChange={(v) => { onChange([v as string]); setOpen(false) }} />
        )}
      </Popover>
    </Section>
  )
}
