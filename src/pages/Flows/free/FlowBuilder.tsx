// Full-screen flow builder: canvas in the middle, a right panel for editing the selected step or the issues list,
// and the real chat widget at the bottom right of the canvas while testing.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PanelSlot } from '../PanelSlot'
import { Icon } from '../../../icons/Icon'
import { Button } from '../../../components/Button'
import { Modal, ModalText } from '../../../components/Modal'
import { Tag } from '../../../components/Tag'
import { Tooltip } from '../../../components/Tooltip'
import { BlockPickerPopover } from '../BlockPicker'
import type { PickerAnchor } from '../BlockPicker'
import { FlowCanvas } from './FlowCanvas'
import type { AddTarget, CanvasApi, Measure, TestTrace } from './FlowCanvas'
import { Inspector } from '../Inspector'
import { TestLauncher, TestWidget } from '../TestPanel'
import type { FlowsVariant } from '../FlowsPage'
import { COL, MIN_CARD_GAP, autoLayout, cardBox, collides, connect, copyStep, detachStep, isEnding, newStep, removalCount, removeStep, sameGraph, stepById, stepMeta, stepTitle, subtree, updateStep, validate } from '../model'
import type { Flow, Graph, Step, StepType } from '../model'
import '../FlowBuilder.css'
import './free.css'

type Panel = 'step' | 'issues' | null
type Banner = { tone: 'error' | 'success' | 'info'; text: string; action?: { label: string; run: () => void } } | null

type Props = {
  flow: Flow
  onDraft: (graph: Graph, name: string) => void
  onSave: (graph: Graph, name: string) => void
  onTurnOn: () => void
  onExit: () => void
  layout: FlowsVariant
  onLayout: (l: FlowsVariant) => void
}

export function FlowBuilder({ flow, onDraft, onSave, onTurnOn, onExit, switched }: Props & { switched?: boolean }) {
  // `switched`: opened from the tree's switch, so step positions are stale and get laid out again.
  const [graph, setGraph] = useState<Graph>(flow.draft)
  const [name, setName] = useState(flow.name)
  const [editingName, setEditingName] = useState(false)
  const [measures, setMeasures] = useState<Record<string, Measure>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [picker, setPicker] = useState<{ target: AddTarget; at: PickerAnchor } | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [banner, setBanner] = useState<Banner>(null)
  const [confirm, setConfirm] = useState<{ title: string; text: string; run: () => void } | null>(null)
  const [test, setTest] = useState<{ startAt: string | null; key: number } | null>(null)
  const [trace, setTrace] = useState<TestTrace | undefined>()
  const [needsLayout, setNeedsLayout] = useState(() => switched || flow.draft.steps.every((s) => s.x === 0 && s.y === 0))
  const [fitPending, setFitPending] = useState(true)
  const api = useRef<CanvasApi | null>(null)
  const past = useRef<Graph[]>([])

  const issues = useMemo(() => validate(graph), [graph])
  const errors = issues.filter((i) => i.severity === 'error')
  // Problems stay hidden while building and only show once Save is pressed.
  const shownIssues = useMemo(() => (showErrors ? issues : []), [issues, showErrors])
  const savedVersion = flow.saved
  const dirty = !sameGraph(graph, savedVersion) || name !== flow.name

  useEffect(() => { onDraft(graph, name) }, [graph, name]) // eslint-disable-line react-hooks/exhaustive-deps

  // Lay out a new template or seed once every card has been measured, then fit it on screen.
  useEffect(() => {
    if (needsLayout && graph.steps.every((s) => measures[s.id])) {
      setGraph((g) => autoLayout(g, Object.fromEntries(Object.entries(measures).map(([k, m]) => [k, m.h])), Object.fromEntries(Object.entries(measures).map(([k, m]) => [k, m.outs]))))
      setNeedsLayout(false)
      setFitPending(true)
    }
  }, [needsLayout, measures, graph.steps])
  useEffect(() => {
    if (fitPending && !needsLayout && graph.steps.every((s) => measures[s.id])) { api.current?.fit(); setFitPending(false) }
  }, [fitPending, needsLayout, measures, graph.steps])
  // Once everything is fixed, the red highlighting can go.
  useEffect(() => { if (showErrors && errors.length === 0) { setShowErrors(false); setBanner({ tone: 'success', text: 'All branches end somewhere now. You can save the flow.' }) } }, [errors.length, showErrors])

  // ----- changes -----
  const commit = useCallback((fn: (g: Graph) => Graph) => {
    setGraph((g) => { past.current = [...past.current.slice(-49), g]; return fn(g) })
  }, [])
  const undo = useCallback(() => {
    const prev = past.current.pop()
    if (prev) { setGraph(prev); setBanner({ tone: 'info', text: 'Undone' }) }
  }, [])
  const onMeasure = useCallback((id: string, m: Measure) => setMeasures((x) => ({ ...x, [id]: m })), [])
  const select = (id: string | null) => {
    // The Trigger has nothing to edit, so clicking it opens no side sheet.
    if (id && stepById(graph, id)?.type === 'start') id = null
    setSelected(id)
    setPicker(null)
    if (id) setPanel('step')
    else setPanel((p) => (p === 'step' ? null : p))
  }
  const goTo = (id: string) => { if (stepById(graph, id)?.type !== 'start') { setSelected(id); setPanel('step') } api.current?.focus(id) }

  const addStep = (type: StepType | 'paste', t: AddTarget) => {
    const parent = stepById(graph, t.stepId)
    if (!parent) return
    const out = parent.outs.find((o) => o.id === t.outId)!
    const oy = measures[parent.id]?.outs[out.id] ?? 60
    const y = parent.outs.length === 1 ? parent.y : Math.round((parent.y + oy - 24) / 20) * 20
    const created = type === 'paste' ? (copied ? copyStep(copied, parent.x + COL, y) : null) : newStep(type, parent.x + COL, y)
    if (!created) return
    const old = out.to
    // A new condition's Else goes straight to an AI agent, so only the If and Else if branches need setting up.
    const elseAi = created.type === 'condition' && type !== 'paste' ? newStep('aiAgent', created.x + COL, created.y + 140) : null
    commit((g) => {
      let steps = g.steps
      if (t.insert && old) {
        const moving = new Set(subtree(g, old))
        steps = steps.map((s) => (moving.has(s.id) ? { ...s, x: s.x + COL } : s))
        if (created.outs[0]) created.outs[0].to = old
      } else {
        // Nudge down until it keeps at least MIN_CARD_GAP (6 dots) clear of every other card.
        const hit = () => steps.some((s) => collides([cardBox(created, 120)], [cardBox(s, measures[s.id]?.h ?? 120)], MIN_CARD_GAP))
        let n = 0
        while (hit() && n++ < 40) created.y += 20
      }
      steps = steps.map((s) => (s.id === parent.id ? { ...s, outs: s.outs.map((o) => (o.id === out.id ? { ...o, to: created.id } : o)) } : s))
      if (!elseAi) return { steps: [...steps, created] }
      // Built fresh on every run (React may run this twice), so Else always points at the AI agent that's kept.
      const ai = { ...elseAi, y: created.y + 140 }
      const placed = [...steps, created]
      let n = 0
      while (placed.some((s) => collides([cardBox(ai, 120)], [cardBox(s, measures[s.id]?.h ?? 120)], MIN_CARD_GAP)) && n++ < 40) ai.y += 20
      const cond = { ...created, outs: created.outs.map((o) => (o.label === 'Else' ? { ...o, to: ai.id } : o)) }
      return { steps: [...steps, cond, ai] }
    })
    setPicker(null)
    setSelected(created.id)
    setPanel('step')
  }

  // Duplicate: copy the step, then place it from any "+" or "Add step" (the picker offers "Paste" at the top).
  const [copied, setCopied] = useState<Step | null>(null)
  // Duplicate drops an unconnected copy just below the original; drag a port's dot onto it to wire it in.
  const duplicate = (id: string) => {
    const s = stepById(graph, id)
    if (!s || s.type === 'start') return
    const h = measures[s.id]?.h ?? 120
    const copy = copyStep(s, s.x, s.y + h + MIN_CARD_GAP)
    const hit = (steps: Step[]) => steps.some((o) => collides([cardBox(copy, h)], [cardBox(o, measures[o.id]?.h ?? 120)], MIN_CARD_GAP))
    let n = 0
    while (hit(graph.steps) && n++ < 60) copy.y += 20
    commit((g) => ({ steps: [...g.steps, copy] }))
    setCopied(s)
    setSelected(copy.id); setPanel('step')
    requestAnimationFrame(() => requestAnimationFrame(() => api.current?.focus(copy.id)))
    setBanner({ tone: 'info', text: `Duplicated “${stepTitle(s)}”. Drag a dot onto it to connect it.`, action: { label: 'Undo', run: undo } })
  }

  const deleteStep = (id: string) => {
    const s = stepById(graph, id)
    if (!s || s.type === 'start') return
    // Only this step goes; anything after it stays on the canvas, unconnected, so nothing is lost by accident.
    commit((g) => detachStep(g, id))
    setSelected(null); setPanel((p) => (p === 'step' ? null : p))
    setBanner({ tone: 'info', text: 'Step deleted', action: { label: 'Undo', run: undo } })
  }

  const removeOut = (stepId: string, outId: string) => {
    const s = stepById(graph, stepId)
    const out = s?.outs.find((o) => o.id === outId)
    if (!s || !out) return
    // The button goes; what it led to stays on the canvas, unconnected.
    commit((g) => updateStep(g, stepId, (x) => ({ ...x, outs: x.outs.filter((o) => o.id !== outId), data: x.data.catchAll === outId ? { ...x.data, catchAll: undefined } : x.data })))
  }

  const tidy = () => {
    commit((g) => autoLayout(g, Object.fromEntries(Object.entries(measures).map(([k, m]) => [k, m.h])), Object.fromEntries(Object.entries(measures).map(([k, m]) => [k, m.outs]))))
    setFitPending(true)
  }

  const save = () => {
    if (errors.length > 0) {
      setShowErrors(true)
      setPanel('issues')
      setSelected(null)
      setBanner({ tone: 'error', text: `Can’t save yet: ${errors.length} ${errors.length === 1 ? 'thing needs' : 'things need'} fixing. Every button and branch has to end in an AI agent, Assign or End chat step.` })
      return
    }
    onSave(graph, name)
    onExit()
  }

  const startTest = (startAt: string | null) => {
    setPanel(null)
    setSelected(null)
    setTest((t) => ({ startAt, key: (t?.key ?? 0) + 1 }))
  }
  const closeTest = () => { setTest(null); setTrace(undefined) }

  // Keyboard: Delete removes the selected step, Esc closes things, ⌘/Ctrl+Z undoes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return }
      if (typing) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); deleteStep(selected) }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && selected) { e.preventDefault(); duplicate(selected); return }
      if (e.key === 'Escape') { if (picker) setPicker(null); else if (panel === 'step') select(null); else if (test) closeTest() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const sel = selected ? stepById(graph, selected) : undefined
  const status = flow.live ? (dirty ? 'Live · unsaved changes' : 'Live') : flow.saved ? (dirty ? 'Off · unsaved changes' : 'Off') : 'Draft'

  return (
    <div className="fb-root fb-free">
      <header className="fb-top">
        <Tooltip content="Back to flows" placement="bottom" portal>
          <Button variant="ghost" size="sm" iconOnly aria-label="Back to flows" onClick={onExit}><Icon name="arrowback" size={16} /></Button>
        </Tooltip>
        <div className="fb-top__name">
          {editingName ? (
            <input className="fb-top__name-input" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => { setEditingName(false); if (!name.trim()) setName(flow.name) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur() }} />
          ) : (
            <button type="button" className="fb-top__name-btn" onClick={() => setEditingName(true)}>{name}<Icon name="edit" size={14} /></button>
          )}
          <Tag color={flow.live ? 'green' : 'default'}>{status}</Tag>
        </div>
        <span className="fb-top__autosave"><Icon name="tick" size={14} />Drafts are saved automatically</span>

        <div className="fb-top__actions">
          {showErrors && errors.length > 0 && (
            <button type="button" className={`fb-health is-bad${panel === 'issues' ? ' is-open' : ''}`} onClick={() => setPanel((p) => (p === 'issues' ? null : 'issues'))}>
              <Icon name="erroricon" size={16} />
              {errors.length} {errors.length === 1 ? 'error' : 'errors'}
            </button>
          )}
          <Button variant="secondary" size="sm" iconLeft={<Icon name={test ? "close" : "play"} size={16} />} onClick={() => (test ? closeTest() : startTest(null))}>{test ? 'Stop test' : 'Test flow'}</Button>
          <Button variant="primary" size="sm" onClick={save} disabled={!dirty && !!flow.saved}>Save flow</Button>
        </div>
      </header>

      <div className="fb-main">
        <div className="fb-stage">
          <FlowCanvas
            graph={graph} selectedId={selected} onSelect={select} onTidy={tidy}
            onMove={(id, x, y) => setGraph((g) => updateStep(g, id, (s) => ({ ...s, x, y })))}
            onAdd={(target, at) => setPicker({ target, at })} pendingAdd={picker?.target}
            issues={shownIssues} showErrors={showErrors} trace={test ? trace : undefined}
            measures={measures} onMeasure={onMeasure} apiRef={api}
            onConnect={(stepId, outId, target) => commit((g) => connect(g, stepId, outId, target))}
          />
          {/* No banner: undo is ⌘/Ctrl+Z, and Save opens the issues list when something needs fixing. */}
          {test && (
            <TestWidget
              graph={graph} flowName={name} startAt={test.startAt} runKey={test.key}
              onTrace={setTrace} onGoTo={goTo} onClose={closeTest} onRestart={() => setTest((t) => t && { ...t, key: t.key + 1 })}
            />
          )}
          {/* The chat launcher stays bottom right at all times; with no test running it starts one. */}
          {!test && <TestLauncher onStart={() => startTest(null)} />}
        </div>

        {/* One slot for the side panel: it slides in when a panel opens; switching steps inside it doesn't replay the slide. */}
        <PanelSlot show={panel === 'issues' || (panel === 'step' && !!sel)}>
        {panel === 'step' && sel && (
          <Inspector
            key={sel.id} step={sel} issues={shownIssues.filter((i) => i.stepId === sel.id)} onDismissErrors={() => setShowErrors(false)}
            onChange={(fn) => setGraph((g) => updateStep(g, sel.id, fn))}
            onRemoveOut={(outId) => removeOut(sel.id, outId)}
            onDelete={() => deleteStep(sel.id)} onDuplicate={() => duplicate(sel.id)} onClose={() => select(null)} onTestFrom={() => startTest(sel.id)}
          />
        )}
        {panel === 'issues' && <IssuesPanel graph={graph} issues={shownIssues} onGoTo={goTo} onClose={() => setPanel(null)} />}
        </PanelSlot>
      </div>

      <BlockPickerPopover picker={picker} copied={copied} onClose={() => setPicker(null)} onPick={(t, target) => addStep(t, target)} />

      {confirm && (
        <div className="fb-scrim"><Modal title={confirm.title} icon={<Icon name="delete" size={16} />} onClose={() => setConfirm(null)}
          actions={<><Button variant="secondary" size="sm" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="error" size="sm" onClick={confirm.run}>Delete</Button></>}>
          <ModalText>{confirm.text} You can undo this with ⌘Z.</ModalText>
        </Modal></div>
      )}
    </div>
  )
}

// ---------- issues ----------

function IssuesPanel({ graph, issues, onGoTo, onClose }: { graph: Graph; issues: ReturnType<typeof validate>; onGoTo: (id: string) => void; onClose: () => void }) {
  const byStep = new Map<string, typeof issues>()
  for (const i of issues) byStep.set(i.stepId, [...(byStep.get(i.stepId) ?? []), i])
  const errors = issues.filter((i) => i.severity === 'error').length
  return (
    <aside className="fb-panel" aria-label="Issues">
      {/* Same header as the step side sheet: grey bar, title, Close */}
      <header className="fb-panel__head fb-panel__head--edit">
        <h2 className="fb-panel__title">{errors ? 'Needs your attention' : 'Ready to save'}</h2>
        <div className="fb-panel__actions">
          <Tooltip content="Close" placement="top" portal><Button variant="ghost" size="sm" iconOnly aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></Button></Tooltip>
        </div>
      </header>
      <div className="fb-panel__body fb-scrollable fb-issues-list">
        {issues.length === 0 && <p className="fb-help">Nothing to fix. Every button and branch leads to an ending. Test the flow, then save it.</p>}
        {[...byStep.entries()].map(([id, list]) => {
          const s = stepById(graph, id) as Step
          if (!s) return null
          const meta = stepMeta[s.type]
          return (
            <button key={id} type="button" className="fb-issue-card" onClick={() => onGoTo(id)}>
              <span className="fb-issue-card__icon"><Icon name={meta.icon} size={14} /></span>
              <span className="fb-issue-card__body">
                <span className="fb-issue-card__title">{meta.label} · {stepTitle(s)}</span>
                {list.map((i, n) => <span key={n} className={`fb-issue-card__msg is-${i.severity}`}>{i.message}</span>)}
              </span>
              <Icon name="chevronright" size={16} />
            </button>
          )
        })}
      </div>
    </aside>
  )
}
