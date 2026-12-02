// The right panel for the selected step. Every change applies straight away (no Save/Cancel inside the panel).
import { Fragment, useEffect, useRef, useState } from 'react'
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
import { ListIcon, ListItem } from '../../components/List'
import { Tooltip } from '../../components/Tooltip'
import { CustomFieldSheet } from './CustomFieldForm'
import { SortableList, SortableRow } from './Sortable'
import { activeFields, agents, agentById, describeCondition, fieldById, fieldTypeIcon, fieldTypeLabel, fromRules, MAX_RULES, needsValue, operatorLabel, operatorsFor, rulesOf, stepMeta, uid, useCustomFields, buttonLabel, branchesOf, syncFieldOptions } from './model'
import type { Branch, Issue, Operator, RouteMode, Rule, Step, StepData } from './model'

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
          {/* Step actions together, then a divider, then Close (which only hides the panel) */}
          {step.type !== 'start' && (<span className="fb-panel__tools">
            {onDuplicate && <Tooltip content="Duplicate (⌘D)" placement="bottom" portal><Button variant="ghost" size="sm" iconOnly aria-label="Duplicate step" onClick={onDuplicate}><Icon name="emailtemplates" size={16} /></Button></Tooltip>}
            <Tooltip content="Delete step" placement="bottom" portal><Button variant="ghost" size="sm" iconOnly aria-label="Delete step" onClick={onDelete}><Icon name="delete" size={16} /></Button></Tooltip>
          </span>)}
          {step.type !== 'start' && <span className="fb-panel__sep" aria-hidden="true" />}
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
        {step.type === 'condition' && <ConditionEditor step={step} onChange={onChange} />}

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
  // A dropdown made from these buttons follows their labels as they change.
  const labelsKey = opts.map((o) => buttonLabel(step, o)).join('\u0001')
  useEffect(() => {
    if (saveField?.sourceStep === step.id) syncFieldOptions(saveField.id, labelsKey.split('\u0001'))
  }, [labelsKey, saveField?.id, saveField?.sourceStep, step.id])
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
      {/* Typing: a settings row (label left, switch right). Replies that match no button follow the PRD: the buttons are
          shown once more, then the chat goes to the unassigned queue. */}
      <Section label="Free-text replies">
        <div className="fb-setting">
          <label className="fb-setting__row">
            <span className="fb-setting__text">Let users type<span>Users can type a reply instead of tapping a button</span></span>
            <Switch checked={typing} onChange={(e) => setData({ allowTyping: e.target.checked })} aria-label="Let users type" />
          </label>
        </div>
      </Section>
      <SaveToField value={step.data.saveTo} types={['text']} onChange={(saveTo) => setData({ saveTo })} fromButtons={{ stepId: step.id, labels: opts.map((o) => buttonLabel(step, o)) }} />
    </>
  )
}

// ---------- Condition ----------

/** Condition (If / Else if / Else): each branch is a list of checks on custom fields; the first branch that holds wins,
 *  otherwise Else. Branches line up with the step's outputs, Else being the last. */
function ConditionEditor({ step, onChange }: { step: Step; onChange: Props['onChange'] }) {
  const d = step.data
  const branches = branchesOf(d)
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
  const branchEditor = (b: Branch, bi: number) => (
    <>
      {b.rules.map((r, n) => (
        <Fragment key={r.id ?? n}>
          {n > 0 && (
            <button type="button" className="fb-cond__join" title="Switch between AND and OR" onClick={() => setBranches(branches.map((x, i) => (i === bi ? { ...x, match: x.match === 'any' ? 'all' : 'any' } : x)))}>
              {b.match === 'any' ? 'or' : 'and'}
            </button>
          )}
          <RuleBox rule={r} canRemove={b.rules.length > 1}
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
      </section>
    </div>
  )
}

/** One check, in a grey box: the field, how it's compared, and the value. */
function RuleBox({ rule: r, canRemove, onChange, onRemove }: { rule: Rule; canRemove: boolean; onChange: (p: Partial<Rule>) => void; onRemove: () => void }) {
  const f = fieldById(r.field)
  return (
    <div className="fb-cond__box">
      <div className="fb-cond__box-head">
        <span className="fb-cond__box-label">Condition</span>
        <Tooltip content="Checks what Omni knows about the user, from their contact, account and chat fields" portal><span className="fb-cond__info"><Icon name="info" size={14} /></span></Tooltip>
        {canRemove && <Button variant="ghost" size="xs" iconOnly aria-label="Remove condition" title="Remove" onClick={onRemove}><Icon name="close" size={14} /></Button>}
      </div>
      <SelectField
        placeholder="Pick a field" value={r.field}
        options={activeFields().map((c) => ({ value: c.id, label: c.label, icon: fieldTypeIcon[c.type] }))}
        onChange={(field) => { const nf = fieldById(field)!; onChange({ field, op: operatorsFor[nf.type][0], value: '' }) }}
        searchable searchPlaceholder="Search custom fields"
      />
      {/* How it's compared and the value share one line, so a check takes two rows instead of three */}
      {f && (
        <div className={`fb-cond__pair${needsValue(r.op) ? '' : ' is-single'}`}>
          <SelectField value={r.op} options={operatorsFor[f.type].map((o) => ({ value: o, label: operatorLabel[o][0].toUpperCase() + operatorLabel[o].slice(1) }))} onChange={(op) => onChange({ op: op as Operator })} />
          {needsValue(r.op) && (
            f.type === 'dropdown' ? (
              <SelectField placeholder="Pick a value" value={r.value} options={f.options!.map((o) => ({ value: o, label: o }))} onChange={(value) => onChange({ value })} />
            ) : (
              <Input
                size="md" fullWidth type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} aria-label="Value"
                prefix={f.id === 'mrr' ? '$' : undefined} placeholder={f.type === 'number' ? '1000' : 'Value'}
                value={r.value ?? ''} onChange={(e) => onChange({ value: e.target.value })}
              />
            )
          )}
        </div>
      )}
    </div>
  )
}

// ---------- Shared fields ----------

function SaveToField({ value, types, onChange, fromButtons }: { value?: string; types: ('dropdown' | 'text' | 'number' | 'date')[]; onChange: (v: string | undefined) => void; fromButtons?: { stepId: string; labels: string[] } }) {
  useCustomFields()
  const [creating, setCreating] = useState<HTMLElement | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  // Buttons list text fields plus any dropdown made from these buttons; other dropdowns are hidden (their options
  // would have to match the labels by hand). The chosen field always stays listed.
  const list = activeFields().filter((c) => types.includes(c.type) || c.id === value || (fromButtons && c.sourceStep === fromButtons.stepId))
  const open = () => setCreating(anchor.current?.closest<HTMLElement>('.fb-panel') ?? document.body)
  return (
    <Section label="Save the answer to">
      <SelectField
        placeholder="Don’t save" value={value ?? 'none'}
        options={[
          { value: 'none', label: 'Don’t save', icon: 'close', iconBackground: true },
          ...list.map((c) => ({ value: c.id, label: c.label, icon: fieldTypeIcon[c.type], iconBackground: true })),
        ]}
        searchable searchPlaceholder="Search custom fields"
        onChange={(v) => onChange(v === 'none' ? undefined : v)}
        footer={(close) => (
          <ListItem compact label={fromButtons ? 'Create a dropdown from these buttons' : 'Create a new custom field'} leading={<ListIcon name="add" background />} onClick={() => { close(); open() }} />
        )}
      />
      {/* A field made here also lands in Chat-Support › Custom fields; this step then saves into it. From Buttons it opens
          on a Dropdown already holding the button labels, and stays in step with them. */}
      <div ref={anchor} hidden />
      {creating && (
        <CustomFieldSheet
          container={creating} prefill={fromButtons?.labels} sourceStep={fromButtons?.stepId}
          onClose={() => setCreating(null)} onCreated={(f) => { setCreating(null); onChange(f.id) }}
        />
      )}
    </Section>
  )
}

export function SelectField({ label, placeholder, value, options, onChange, searchable, searchPlaceholder, footer }: { label?: string; placeholder?: string; value?: string; options: DropdownOption[]; onChange: (v: string) => void; searchable?: boolean; searchPlaceholder?: string; /** A row pinned under the list (it doesn't scroll); called with a close() for the menu. */ footer?: (close: () => void) => ReactNode }) {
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
        {footer ? (
          <div className="fb-dd">
            <Dropdown options={options} value={value} searchable={searchable} searchPlaceholder={searchPlaceholder} onChange={(v) => { onChange(v as string); setOpen(false) }} />
            <div className="fb-dd__footer">{footer(() => setOpen(false))}</div>
          </div>
        ) : <Dropdown options={options} value={value} searchable={searchable} searchPlaceholder={searchPlaceholder} onChange={(v) => { onChange(v as string); setOpen(false) }} />}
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
