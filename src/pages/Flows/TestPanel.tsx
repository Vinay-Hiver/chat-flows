// Test the flow before saving, in the real chat widget: it opens from the bottom right of the canvas, styled with the
// saved Widget Design settings, and runs the draft step by step while lighting up the path on the canvas.
// Works on unfinished flows too: when a branch leads nowhere, the test stops there and points at the step.
// Notes only the admin sees (condition checks, routing details, "What the agent sees") are marked "Test only".
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { Icon } from '../../icons/Icon'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Switch } from '../../components/Switch'
import { SelectField } from './Inspector'
import { contactByEmail, customerValues } from '../Customers/customerFields'
import { agentById, customFields, describeCondition, fieldLabel, describeRoute, evaluate, fieldById, firstName, matchOption, rulesOf, stepById, branchesOf, conditionOutName, pickOut } from './model'
import type { Graph, Out, Step, Visitor } from './model'
import type { TestTrace } from './FlowCanvas'
import { launcherImage, loadSettings } from '../WidgetDesign/widgetSettings'
import '../WidgetDesign/WidgetDesignPage.css'
import '../ChatInteraction/ChatInteractionPage.css'

const DEFAULT_LOGO = '/widget/logo-placeholder.svg'

type Item =
  | { kind: 'bot'; text: string }
  | { kind: 'visitor'; text: string }
  | { kind: 'choices'; stepId: string; options: Out[]; picked?: string }
  | { kind: 'system'; text: string; detail?: string; tone?: 'ok' | 'info'; /** What the visitor sees, as a divider. Without it, nothing shows in the widget. */ visitor?: string }
  | { kind: 'stuck'; stepId: string; text: string }
  | { kind: 'summary'; answers: { q: string; a: string }[]; path: string[]; ending: string }

type Props = {
  graph: Graph
  flowName: string
  startAt: string | null
  runKey: number
  onTrace: (t: TestTrace | undefined) => void
  onGoTo: (stepId: string) => void
  onClose: () => void
  onRestart: () => void
  /** What the chat shows the agent: the flow's messages, the user's replies and handovers. */
  onLog?: (m: { from: 'bot' | 'visitor' | 'event'; text: string }) => void
  /** A run starts, with the custom field values Omni already knows about this user. */
  onStart?: (known: Record<string, string>) => void
  /** The flow saved an answer into a custom field. */
  onSaved?: (fieldId: string, value: string) => void
}

/** Conversation custom fields the sample flows read (Plan, MRR…), as Omni knows them for a returning user. */
export const knownChatValues: Record<string, string> = { customerType: 'Contractor', plan: 'Pro', mrr: '1200', renewalDate: '2027-02-01', country: 'India' }
/** The builder's test user: Priya Nair (priya@rivermill.com), with her Contact and Account as Customers has them now. */
export const TEST_EMAIL = 'priya@rivermill.com'
export const defaultVisitor: Visitor = { loggedIn: true, values: { ...knownChatValues, ...customerValues(contactByEmail(TEST_EMAIL)!) } }

export function TestWidget({ graph, flowName, startAt, runKey, onTrace, onGoTo, onClose, onRestart, onLog, onStart, onSaved }: Props) {
  const [visitor, setVisitor] = useState<Visitor>(defaultVisitor)
  const [showVisitor, setShowVisitor] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  // `confirm`: we asked "Did you mean …?" about one option (outId) and wait for Yes or No.
  const [waiting, setWaiting] = useState<{ stepId: string; type: 'buttons' | 'question' | 'confirm'; misses: number; outId?: string } | null>(null)
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const graphRef = useRef(graph)
  graphRef.current = graph
  const run = useRef({ id: 0, visited: new Set<string>(), taken: new Set<string>(), values: {} as Record<string, string>, known: new Set<string>(), answers: [] as { q: string; a: string }[], path: [] as string[] })
  const rr = useRef<Record<string, number>>({})
  const scroller = useRef<HTMLDivElement>(null)

  const push = (...it: Item[]) => {
    for (const x of it) {
      if (x.kind === 'bot') onLog?.({ from: 'bot', text: x.text })
      else if (x.kind === 'visitor') onLog?.({ from: 'visitor', text: x.text })
      else if (x.kind === 'choices') onLog?.({ from: 'bot', text: x.options.map((o) => o.label.trim() || 'Button').join(' · ') })
      else if (x.kind === 'system' && x.visitor) onLog?.({ from: 'event', text: x.visitor })
    }
    setItems((l) => [...l, ...it])
  }
  const publish = (active?: string, stuckOut?: string) => onTrace({ active, visited: new Set(run.current.visited), taken: new Set(run.current.taken), stuckOut })

  const later = (fn: () => void, ms = 550) => {
    const id = run.current.id
    setTyping(true)
    setTimeout(() => { if (run.current.id === id) { setTyping(false); fn() } }, ms)
  }

  const follow = (s: Step, out: Out | undefined) => {
    if (!out) return
    if (!out.to || !stepById(graphRef.current, out.to)) {
      const what = s.type === 'buttons' ? `The “${out.label}” button` : s.type === 'condition' ? `The “${conditionOutName(s, s.outs.indexOf(out))}” branch` : 'This step'
      push({ kind: 'stuck', stepId: s.id, text: `${what} leads nowhere, so a real user would be stuck here. Add a next step before saving.` })
      publish(s.id, out.id)
      return
    }
    run.current.taken.add(out.id)
    const next = out.to
    later(() => visit(next))
  }

  const finish = (ending: string) => {
    push({ kind: 'summary', answers: run.current.answers, path: run.current.path, ending })
  }

  const visit = (id: string) => {
    const s = stepById(graphRef.current, id)
    if (!s) return
    const r = run.current
    r.visited.add(id)
    publish(id)
    const d = s.data
    switch (s.type) {
      case 'start': follow(s, s.outs[0]); break
      case 'message': push({ kind: 'bot', text: d.text?.trim() || '(empty message)' }); follow(s, s.outs[0]); break
      case 'buttons':
        push({ kind: 'bot', text: d.text?.trim() || '(no question)' }, { kind: 'choices', stepId: s.id, options: s.outs.filter((o) => !o.fallback) })
        setWaiting({ stepId: s.id, type: 'buttons', misses: 0 })
        break
      case 'question': {
        // "Skip when known": the user's Contact or Account already has a value for the field.
        const f = fieldById(d.saveTo)
        if (f?.level && d.skipIfKnown && r.known.has(f.id)) {
          push({ kind: 'system', tone: 'info', text: 'Question skipped', detail: `${fieldLabel(f)} is already ${r.values[f.id]}` })
          follow(s, s.outs[0])
          break
        }
        push({ kind: 'bot', text: d.text?.trim() || '(empty question)' })
        setWaiting({ stepId: s.id, type: 'question', misses: 0 })
        break
      }
      case 'condition': {
        // Only fields Omni knows (or the flow collected) count; the rest make their rule not met.
        const knownValues = Object.fromEntries(Object.entries(r.values).filter(([k]) => r.known.has(k)))
        const pick = pickOut(s, { loggedIn: true, values: knownValues })
        const facts = branchesOf(d).flatMap((b) => b.rules).map((rule) => {
          const f = fieldById(rule.field)
          if (!f) return 'No field picked'
          const raw = knownValues[f.id] ?? ''
          return raw ? `${fieldLabel(f)} is ${f.type === 'number' ? Number(raw).toLocaleString() : raw}` : `${fieldLabel(f)} isn’t known for this user`
        })
        push({ kind: 'system', tone: 'info', text: `Checked the condition → ${conditionOutName(s, pick)}`, detail: [...new Set(facts)].join('. ') })
        follow(s, s.outs[pick])
        break
      }
      case 'aiAgent':
        push({ kind: 'system', tone: 'ok', visitor: 'AI Agent has joined the conversation', text: 'Handed to the AI agent', detail: `With ${r.answers.length} answer${r.answers.length === 1 ? '' : 's'} as context. If it hands over: ${describeRoute(d.mode, d.agents)}.` })
        finish('AI agent')
        publish(id)
        break
      case 'assign': {
        const ids = (d.agents ?? []).filter(agentById)
        let text = 'Sent to the unassigned queue'
        let detail = 'No agents picked on this step.'
        if (d.mode === 'one' && ids[0]) { text = `Assigned to ${agentById(ids[0])!.name}`; detail = agentById(ids[0])!.online ? 'Lands in their queue.' : 'They’re away, but it lands in their queue anyway because they were picked on purpose.' }
        else if (ids.length) {
          const online = ids.filter((x) => agentById(x)!.online)
          if (online.length === 0) { text = 'Sent to the unassigned queue'; detail = `None of ${ids.map(firstName).join(', ')} is available right now.` }
          else {
            const n = rr.current[s.id] ?? 0
            rr.current[s.id] = n + 1
            const who = agentById(online[n % online.length])!
            text = `Assigned to ${who.name} (round robin)`
            detail = `Rotates among ${ids.map(firstName).join(', ')}${online.length < ids.length ? `, skipping ${ids.filter((x) => !agentById(x)!.online).map(firstName).join(', ')} (away)` : ''}.`
          }
        }
        const person = text.startsWith('Assigned to ') ? text.replace('Assigned to ', '').replace(' (round robin)', '') : null
        push({ kind: 'system', tone: 'ok', text, detail, visitor: person ? `${person} has joined the conversation` : 'Connecting you with our support team' })
        finish(text)
        publish(id)
        break
      }
      case 'end':
        if (d.text?.trim()) push({ kind: 'bot', text: d.text })
        push({ kind: 'system', tone: 'ok', text: 'Chat closed by the flow', visitor: 'Conversation Closed' })
        finish('Closed by the flow')
        publish(id)
        break
    }
  }

  const begin = useCallback(() => {
    const r = run.current
    r.id += 1
    r.visited = new Set(); r.taken = new Set(); r.answers = []; r.path = []
    r.values = visitor.loggedIn ? { ...visitor.values } : {}
    r.known = new Set(visitor.loggedIn ? Object.keys(visitor.values).filter((k) => visitor.values[k]?.trim()) : [])
    setItems([]); setWaiting(null); setTyping(false); setDraft('')
    onStart?.(Object.fromEntries([...r.known].map((k) => [k, r.values[k]])))
    const start = startAt ?? graphRef.current.steps.find((s) => s.type === 'start')?.id
    if (start) later(() => visit(start), 250)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey, startAt, visitor])

  useEffect(() => { begin() }, [begin])
  useEffect(() => () => { run.current.id += 1; onTrace(undefined) }, [onTrace])
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }) }, [items, typing])

  const answer = (s: Step, value: string, label: string) => {
    const r = run.current
    r.answers.push({ q: s.data.text?.trim() || label, a: value })
    r.path.push(value)
    const f = fieldById(s.data.saveTo)
    if (!f) return
    // A Contact or Account field the record already fills keeps its value, unless the step replaces it.
    if (f.level === 'account') {
      push({ kind: 'system', tone: 'info', text: `${fieldLabel(f)} not saved`, detail: 'Chat flows can’t save into Account fields' })
      return
    }
    if (f.level && r.known.has(f.id) && !s.data.overwrite) {
      push({ kind: 'system', tone: 'info', text: `${fieldLabel(f)} kept`, detail: `The ${f.level} already has ${r.values[f.id]}, so the answer wasn’t saved` })
      return
    }
    r.values[f.id] = value; r.known.add(f.id); onSaved?.(f.id, value)
  }

  const YES: Out = { id: '__yes', label: 'Yes', to: null }
  const NO: Out = { id: '__no', label: 'No', to: null }
  const settleChoices = (stepId: string, picked: string) => setItems((l) => l.map((it) => (it.kind === 'choices' && it.stepId === stepId && !it.picked ? { ...it, picked } : it)))

  const pick = (stepId: string, out: Out) => {
    const s = stepById(graphRef.current, stepId)
    if (!s || waiting?.stepId !== stepId) return
    // Answer to "Did you mean …?"
    if (waiting.type === 'confirm') {
      settleChoices(stepId, out.id)
      push({ kind: 'visitor', text: out.label })
      const meant = s.outs.find((o) => o.id === waiting.outId)
      if (out.id === YES.id && meant) { setWaiting(null); answer(s, meant.label, 'Choice'); follow(s, meant) }
      else miss(s, waiting.misses, s.outs.find((o) => o.id === waiting.outId)?.label ?? '')
      return
    }
    settleChoices(stepId, out.id)
    push({ kind: 'visitor', text: out.label })
    setWaiting(null)
    answer(s, out.label, 'Choice')
    follow(s, out)
  }

  /** No option fits: show them all once more; the second time, take "Anything else" (or Unassigned). PRD §8. */
  const miss = (s: Step, misses: number, typed: string) => {
    const opts = s.outs.filter((o) => !o.fallback)
    if (misses === 0) {
      setWaiting({ stepId: s.id, type: 'buttons', misses: 1 })
      later(() => push({ kind: 'bot', text: 'Sorry, I didn’t get that. Please pick one of these:' }, { kind: 'choices', stepId: s.id, options: opts }))
      return
    }
    setWaiting(null)
    answer(s, typed, 'Typed')
    const fb = s.outs.find((o) => o.fallback)
    if (fb) follow(s, fb)
    else { push({ kind: 'system', tone: 'ok', text: 'Sent to the unassigned queue', visitor: 'Connecting you with our support team' }); finish('Unassigned queue'); publish(s.id) }
  }

  const send = () => {
    const text = draft.trim()
    if (!text || !waiting || !canType) return
    setDraft('')
    const s = stepById(graphRef.current, waiting.stepId)
    if (!s) return
    if (waiting.type === 'question') {
      push({ kind: 'visitor', text })
      setWaiting(null)
      answer(s, text, 'Answer')
      follow(s, s.outs[0])
      return
    }
    if (waiting.type === 'confirm') {
      // A typed "yes" / "no" answers the question; anything else is read as a fresh reply to the options.
      const yn = matchOption(text, ['yes', 'no'])
      const yes = /^(y|yes|yeah|yep|yup|sure|ok|okay|correct|right)$/i.test(text.trim().replace(/[.!]+$/, '')) || (yn.kind === 'exact' && yn.index === 0)
      const no = /^(n|no|nope|nah|wrong)$/i.test(text.trim().replace(/[.!]+$/, '')) || (yn.kind === 'exact' && yn.index === 1)
      if (yes || no) { pick(s.id, yes ? YES : NO); return }
      settleChoices(s.id, 'none')
    }
    const opts = s.outs.filter((o) => !o.fallback)
    const m = matchOption(text, opts.map((o) => o.label))
    if (m.kind === 'exact') {
      settleChoices(s.id, opts[m.index].id)
      push({ kind: 'visitor', text })
      setWaiting(null)
      answer(s, opts[m.index].label, 'Choice')
      follow(s, opts[m.index])
      return
    }
    push({ kind: 'visitor', text })
    settleChoices(s.id, 'none')
    const misses = waiting.misses
    if (m.kind === 'likely') {
      setWaiting({ stepId: s.id, type: 'confirm', misses, outId: opts[m.index].id })
      later(() => push({ kind: 'bot', text: `Did you mean “${opts[m.index].label}”?` }, { kind: 'choices', stepId: s.id, options: [YES, NO] }))
      return
    }
    if (m.kind === 'ambiguous') {
      setWaiting({ stepId: s.id, type: 'buttons', misses })
      later(() => push({ kind: 'bot', text: 'Did you mean one of these?' }, { kind: 'choices', stepId: s.id, options: m.candidates.map((i) => opts[i]) }))
      return
    }
    miss(s, misses, text)
  }

  const setValue = (id: string, v: string) => setVisitor((x) => ({ ...x, values: { ...x.values, [id]: v } }))
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }

  const [ws] = useState(loadSettings)
  const logo = ws.logo?.url ?? DEFAULT_LOGO
  const style = { '--widget-color': ws.color } as CSSProperties

  // Messages from the same side group together; the name and time sit under the last one.
  const side = (x?: Item) => (x?.kind === 'bot' || x?.kind === 'choices' ? 'in' : x?.kind === 'visitor' ? 'out' : null)
  const rows: ReactNode[] = []
  items.forEach((it, i) => {
    const mine = side(it)
    const first = mine !== null && side(items[i - 1]) !== mine
    const last = mine !== null && side(items[i + 1]) !== mine
    const meta = last && <span className="hot-ci-meta">{mine === 'in' && <>{ws.heading}<i /></>}Just now</span>
    switch (it.kind) {
      case 'bot':
      case 'visitor':
        rows.push(
          <div key={i} className={`hot-ci-msg hot-ci-msg--${mine}${first ? ' hot-ci-msg--first' : ''}`}>
            <div className="hot-ci-bubble"><span className="hot-ci-bubble__text">{it.text}</span></div>
            {meta}
          </div>,
        )
        break
      case 'choices':
        rows.push(
          <div key={i} className="hot-ci-msg hot-ci-msg--in">
            <span className="hot-ci-choices fb-tw-choices">
              {it.options.map((o) => (
                <button key={o.id} type="button" className={it.picked === o.id ? 'is-picked' : undefined} disabled={!!it.picked} onClick={() => pick(it.stepId, o)}>{o.label.trim() || 'Button'}</button>
              ))}
            </span>
            {meta}
          </div>,
        )
        break
      case 'system':
        // Only what the visitor would see: handovers and closing as a divider. Checks, routing detail and the agent's summary stay out of the widget.
        if (it.visitor) rows.push(<div key={i} className="hot-ci-divider">{it.visitor}</div>)
        // A handover isn't the end of the visitor's chat, only of the flow: say so, rather than leave it looking finished.
        if (it.visitor && it.visitor !== 'Conversation Closed') rows.push(<p key={`c${i}`} className="fb-tw-continues">The chat continues</p>)
        break
    }
  })

  // While options are on screen the user can only tap one.
  const canType = !!waiting && !items.some((it) => it.kind === 'choices' && !it.picked)
  const stuck = items.find((it): it is Extract<Item, { kind: 'stuck' }> => it.kind === 'stuck')

  return (
    <div className="fb-tw" style={style}>

      <section className="hot-ci-widget" aria-label="Chat widget (test)">
        <header className="hot-ci-header">
          <img className="hot-ci-header__logo" src={logo} width={40} height={40} alt="" />
          <span className="hot-ci-header__titles"><strong>{ws.heading}</strong><span>{ws.tagline}</span></span>
        </header>
        <div className="hot-ci-thread" ref={scroller} aria-live="polite">
          {rows}
          {typing && <div className="hot-ci-msg hot-ci-msg--in hot-ci-msg--first"><span className="hot-ci-bubble hot-ci-typing" aria-label="Typing"><span className="hot-ci-dots"><i /><i /><i /></span></span></div>}
        </div>
        <form className="hot-ci-footer" onSubmit={(e) => { e.preventDefault(); send() }}>
          <div className="hot-ci-composer">
            <textarea
              value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} rows={2} aria-label="Message" disabled={!canType}
              placeholder="Ask me anything!"
            />
            <div className="hot-ci-composer__tools">
              <span />
              <button type="submit" className={`hot-ci-send${canType && draft.trim() ? ' hot-ci-send--on' : ''}`} aria-label="Send" disabled={!canType || !draft.trim()}><img src="/widget/send.svg" width={16} height={16} alt="" /></button>
            </div>
          </div>
        </form>
      </section>

      <ChatLauncher label="Stop test and close the widget" onClick={onClose} />
    </div>
  )
}

/** The chat widget's launcher, bottom right of the canvas, always there: it opens the test widget, and closes it again. */
function ChatLauncher({ label, onClick }: { label: string; onClick: () => void }) {
  const [ws] = useState(loadSettings)
  const image = launcherImage(ws)
  return (
    <button type="button" className="hot-wd-launcher hot-ci-launcher" style={{ '--widget-color': ws.color } as CSSProperties} aria-label={label} title={label} onClick={onClick}>
      {image ? <img className="hot-ci-launcher__icon" src={image.url} alt="" width={48} height={48} />
        : <span className="hot-wd-launcher__slot hot-ci-launcher__icon"><Icon name="chatsupport" size={24} /></span>}
    </button>
  )
}

/** Shown while no test is running: clicking it starts one from the Start step. */
export function TestLauncher({ onStart }: { onStart: () => void }) {
  return <div className="fb-tw"><ChatLauncher label="Test flow" onClick={onStart} /></div>
}
