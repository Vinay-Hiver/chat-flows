// The flow canvas: pan (drag the background or scroll), zoom (⌘/Ctrl + scroll, pinch, or the controls), drag steps around, click to select.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Icon } from '../../../icons/Icon'
import { Avatar } from '../../../components/Avatar'
import { Tooltip } from '../../../components/Tooltip'
import { ConditionCard } from '../ConditionCard'
import { agentById, describeCondition, describeRoute, describeRule, rulesOf, fieldById, fieldTypeIcon, isEnding, stepMeta, collides, footprint, canConnect, reachable, buttonLabel, branchesOf, conditionOutName, panToKeepInView } from '../model'
import type { Graph, Issue, Step } from '../model'

export const NODE_W = 320 // card width
const IN_Y = 24 // where edges enter a step: the middle of its header
const MIN_K = 0.3
const MAX_K = 1.75

export type View = { x: number; y: number; k: number }
export type CanvasApi = { fit: () => void; focus: (id: string) => void; zoomBy: (f: number) => void }
/** Where a new step goes: after an output that leads nowhere, or in the middle of an existing connection. */
export type AddTarget = { stepId: string; outId: string; insert: boolean }
export type Measure = { h: number; outs: Record<string, number> }

export type TestTrace = { active?: string; visited: Set<string>; taken: Set<string>; stuckOut?: string }

type Props = {
  graph: Graph
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => void
  onMoveEnd?: () => void
  onAdd: (t: AddTarget, at: { x: number; y: number; left?: number }) => void
  pendingAdd?: AddTarget | null
  issues: Issue[]
  showErrors: boolean
  trace?: TestTrace
  measures: Record<string, Measure>
  onMeasure: (id: string, m: Measure) => void
  apiRef: RefObject<CanvasApi | null>
  /** Drag from a port's dot onto a step to link them; drop on empty canvas to unlink (target null). */
  onConnect?: (stepId: string, outId: string, target: string | null) => void
  /** Lay the steps out afresh (the broom under Fit to view). */
  onTidy?: () => void
}

/** Dot spacing on the canvas, in canvas units; dragged cards snap to it. */
const GRID = 20

export function FlowCanvas({ graph, selectedId, onSelect, onMove, onMoveEnd, onAdd, pendingAdd, issues, showErrors, trace, measures, onMeasure, apiRef, onConnect, onTidy }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ x: 80, y: 120, k: 1 })
  const viewRef = useRef(view)
  // Latest graph and card heights, for settling a dropped card (the drag handlers outlive a render).
  const latest = useRef({ graph, measures, selectedId })
  latest.current = { graph, measures, selectedId }
  viewRef.current = view
  const panAnim = useRef(0)
  const stopPanAnim = useCallback(() => {
    if (panAnim.current) { cancelAnimationFrame(panAnim.current); panAnim.current = 0 }
  }, [])
  const panTo = useCallback((tx: number, ty: number) => {
    stopPanAnim()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setView((v) => ({ ...v, x: tx, y: ty }))
      return
    }
    const sx = viewRef.current.x, sy = viewRef.current.y
    const start = performance.now()
    const dur = 220
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur)
      const ease = 1 - (1 - t) ** 3
      setView((v) => ({ ...v, x: sx + (tx - sx) * ease, y: sy + (ty - sy) * ease }))
      if (t < 1) panAnim.current = requestAnimationFrame(step)
      else panAnim.current = 0
    }
    panAnim.current = requestAnimationFrame(step)
  }, [stopPanAnim])
  const keepInView = useCallback((id: string) => {
    const el = wrap.current
    const s = latest.current.graph.steps.find((x) => x.id === id)
    if (!el || !s) return
    const h = latest.current.measures[id]?.h ?? 140
    const padR = s.outs.some((o) => !o.to) ? 92 : 48
    const next = panToKeepInView(el.clientWidth, el.clientHeight, viewRef.current, { x1: s.x, y1: s.y, x2: s.x + NODE_W, y2: s.y + h }, { right: padR })
    if (next) panTo(next.x, next.y)
  }, [panTo])
  const [dragging, setDragging] = useState<'pan' | 'node' | 'link' | null>(null)
  // The line being dragged out of a port, and the step under the pointer (ok: a link there is allowed).
  const [link, setLink] = useState<{ x1: number; y1: number; x2: number; y2: number; over: string | null; ok: boolean } | null>(null)
  const linked = useMemo(() => reachable(graph), [graph])

  const errorsByStep = useMemo(() => {
    const m: Record<string, number> = {}
    for (const i of issues) if (i.severity === 'error') m[i.stepId] = (m[i.stepId] ?? 0) + 1
    return m
  }, [issues])
  const warnByStep = useMemo(() => new Set(issues.filter((i) => i.severity === 'warning').map((i) => i.stepId)), [issues])

  // ----- view controls -----
  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    stopPanAnim()
    setView((v) => {
      const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor))
      const f = k / v.k
      return { k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f }
    })
  }, [stopPanAnim])
  const fit = useCallback(() => {
    stopPanAnim()
    const el = wrap.current
    if (!el || graph.steps.length === 0) return
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
    for (const s of graph.steps) {
      const h = measures[s.id]?.h ?? 120
      x1 = Math.min(x1, s.x); y1 = Math.min(y1, s.y); x2 = Math.max(x2, s.x + NODE_W + (s.outs.some((o) => !o.to) ? 180 : 0)); y2 = Math.max(y2, s.y + h)
    }
    const pad = 64
    const k = Math.min(1, Math.max(MIN_K, Math.min((el.clientWidth - pad * 2) / (x2 - x1), (el.clientHeight - pad * 2) / (y2 - y1))))
    setView({ k, x: (el.clientWidth - (x2 - x1) * k) / 2 - x1 * k, y: (el.clientHeight - (y2 - y1) * k) / 2 - y1 * k })
  }, [graph.steps, measures, stopPanAnim])
  const focus = useCallback((id: string) => {
    stopPanAnim()
    const el = wrap.current
    const s = graph.steps.find((x) => x.id === id)
    if (!el || !s) return
    const k = Math.max(viewRef.current.k, 0.9)
    const h = measures[id]?.h ?? 120
    setView({ k, x: el.clientWidth / 2 - (s.x + NODE_W / 2) * k, y: el.clientHeight / 2 - (s.y + h / 2) * k })
  }, [graph.steps, measures, stopPanAnim])
  useEffect(() => {
    apiRef.current = { fit, focus, zoomBy: (f) => { const el = wrap.current; if (el) zoomAt(f, el.clientWidth / 2, el.clientHeight / 2) } }
  }, [apiRef, fit, focus, zoomAt])

  // Keep the selected step clear of the side sheet when selected or when the stage narrows.
  useEffect(() => {
    if (!selectedId) return
    const id = requestAnimationFrame(() => keepInView(selectedId))
    return () => cancelAnimationFrame(id)
  }, [selectedId, keepInView])
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let prevW = el.clientWidth
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth
      if (w < prevW && latest.current.selectedId) keepInView(latest.current.selectedId)
      prevW = w
    })
    ro.observe(el)
    return () => { ro.disconnect(); stopPanAnim() }
  }, [keepInView, stopPanAnim])

  // Scroll pans, ⌘/Ctrl + scroll (and trackpad pinch) zooms towards the pointer.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.fb-scrollable')) return
      e.preventDefault()
      stopPanAnim()
      const r = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top)
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt, stopPanAnim])

  // ----- pointer: pan the background, drag a step -----
  const startPan = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return
    stopPanAnim()
    const sx = e.clientX, sy = e.clientY, v0 = viewRef.current
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return
      moved = true
      setDragging('pan')
      setView({ ...v0, x: v0.x + ev.clientX - sx, y: v0.y + ev.clientY - sy })
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      setDragging(null)
      if (!moved) onSelect(null)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  // ----- pointer: drag a new link out of a port -----
  const toWorld = (cx: number, cy: number) => {
    const r = wrap.current!.getBoundingClientRect(), v = viewRef.current
    return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k }
  }
  const stepAt = (x: number, y: number) => {
    const { graph: g, measures: m } = latest.current
    for (let i = g.steps.length - 1; i >= 0; i--) {
      const st = g.steps[i]
      if (x >= st.x && x <= st.x + NODE_W && y >= st.y && y <= st.y + (m[st.id]?.h ?? 120)) return st.id
    }
    return null
  }
  const startLink = (e: React.PointerEvent, s: Step, outId: string) => {
    if (e.button !== 0 || !onConnect) return
    e.stopPropagation(); e.preventDefault()
    const oy = latest.current.measures[s.id]?.outs[outId]
    if (oy == null) return
    const x1 = s.x + NODE_W, y1 = s.y + oy
    const sx = e.clientX, sy = e.clientY
    let moved = false, over: string | null = null, ok = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return
      moved = true
      setDragging('link')
      const p = toWorld(ev.clientX, ev.clientY)
      over = stepAt(p.x, p.y)
      ok = !!over && canConnect(latest.current.graph, s.id, over)
      setLink({ x1, y1, x2: p.x, y2: p.y, over, ok })
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      setDragging(null); setLink(null)
      if (!moved) return
      const had = s.outs.find((o) => o.id === outId)?.to
      if (over && ok) onConnect(s.id, outId, over)
      else if (!over && had) onConnect(s.id, outId, null)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const startDrag = (e: React.PointerEvent, s: Step) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, textarea, .fb-port__dot')) return
    e.stopPropagation()
    const sx = e.clientX, sy = e.clientY, x0 = s.x, y0 = s.y
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return
      moved = true
      setDragging('node')
      const k = viewRef.current.k
      // Snap the card's top-left corner to the dot grid; hold Option/Alt to place it freely.
      const snap = (v: number) => (ev.altKey ? Math.round(v) : Math.round(v / GRID) * GRID)
      onMove(s.id, snap(x0 + (ev.clientX - sx) / k), snap(y0 + (ev.clientY - sy) / k))
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      setDragging(null)
      if (moved && !ev.altKey) settle(s.id)
      if (moved) onMoveEnd?.()
      else onSelect(s.id)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  /** A card dropped on top of another slides to the nearest free grid spot, keeping one grid step clear. Other cards never move. */
  const settle = (id: string) => {
    const { graph: g, measures: m } = latest.current
    const me = g.steps.find((x) => x.id === id)
    if (!me) return
    // Cards and their "Add next step" pills both count, in both directions.
    const fp = (x: Step) => footprint(x, m[x.id]?.h ?? 120, m[x.id]?.outs)
    const others = g.steps.filter((x) => x.id !== id).map(fp)
    const clear = (x: number, y: number) => { const mine = fp({ ...me, x, y }); return others.every((o) => !collides(mine, o, GRID)) }
    if (clear(me.x, me.y)) return
    // Nearest spot first: rings of grid steps around where it was dropped.
    for (let r = 1; r <= 60; r++) {
      const spots: [number, number][] = []
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) spots.push([dx, dy])
      spots.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]))
      for (const [dx, dy] of spots) {
        const x = me.x + dx * GRID, y = me.y + dy * GRID
        if (clear(x, y)) { onMove(id, x, y); return }
      }
    }
  }

  const addAt = (t: AddTarget, e: React.MouseEvent) => {
    e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    onAdd(t, { x: r.right, y: r.top + r.height / 2, left: r.left })
  }

  // ----- edges -----
  const byId = useMemo(() => Object.fromEntries(graph.steps.map((s) => [s.id, s])), [graph.steps])
  const edges: { key: string; d: string; mid: { x: number; y: number }; taken: boolean; t: AddTarget; to: Step }[] = []
  const ghosts: { key: string; x: number; y: number; px: number; py: number; t: AddTarget; stuck: boolean; label: string }[] = []
  for (const s of graph.steps) {
    const m = measures[s.id]
    if (!m) continue
    for (const o of s.outs) {
      const oy = m.outs[o.id]
      if (oy == null) continue
      const x1 = s.x + NODE_W, y1 = s.y + oy
      if (o.to && byId[o.to]) {
        const t = byId[o.to]
        const x2 = t.x, y2 = t.y + IN_Y
        const dx = Math.max(48, Math.abs(x2 - x1) / 2)
        edges.push({
          key: o.id, d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 6} ${y2}`, mid: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
          taken: !!trace?.taken.has(o.id), t: { stepId: s.id, outId: o.id, insert: true }, to: t,
        })
      } else {
        ghosts.push({ key: o.id, px: x1, py: y1, x: x1 + 44, y: y1, t: { stepId: s.id, outId: o.id, insert: false }, stuck: trace?.stuckOut === o.id, label: o.label })
      }
    }
  }

  // Zoomed out, the dots would crowd into a dark texture: keep them at least 16px apart and fade them.
  let grid = GRID * view.k
  while (grid < 16) grid *= 2
  const dot = `color-mix(in srgb, var(--slateBorderDefault) ${Math.round(Math.min(1, Math.max(0.35, view.k)) * 70)}%, transparent)`
  return (
    <div
      ref={wrap}
      className={`fb-canvas${dragging ? ` is-${dragging}` : ''}${showErrors ? ' show-errors' : ''}`}
      style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x - grid / 2}px ${view.y - grid / 2}px`, backgroundImage: `radial-gradient(${dot} 1px, transparent 1.2px)` }}
      onPointerDown={startPan}
    >
      <div className="fb-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="fb-edges" width="1" height="1" aria-hidden="true">
          {edges.map((e) => (
            <g key={e.key} className={`fb-edge${e.taken ? ' is-taken' : ''}`}>
              <path d={e.d} className="fb-edge__line" />
            </g>
          ))}
          {ghosts.map((g) => <path key={g.key} d={`M ${g.px} ${g.py} L ${g.x} ${g.y}`} className={`fb-ghost-line${g.stuck ? ' is-stuck' : ''}`} />)}
          {link && (() => { const dx = Math.max(48, Math.abs(link.x2 - link.x1) / 2); return <path d={`M ${link.x1} ${link.y1} C ${link.x1 + dx} ${link.y1}, ${link.x2 - dx} ${link.y2}, ${link.x2} ${link.y2}`} className={`fb-link-temp${link.over && !link.ok ? ' is-bad' : ''}`} /> })()}
        </svg>

        {edges.map((e) => (
          <button
            key={`p${e.key}`} type="button" className={`fb-edge-add${pendingAdd?.outId === e.t.outId ? ' is-open' : ''}`} style={{ left: e.mid.x, top: e.mid.y }}
            aria-label="Insert a step here" title={isEnding(e.to.type) ? 'Insert a step before this ending' : 'Insert a step here'}
            onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => addAt(e.t, ev)}
          >
            <Icon name="add" size={14} />
          </button>
        ))}

        {ghosts.map((g) => (
          <button
            key={`g${g.key}`} type="button"
            className={`fb-ghost${pendingAdd?.outId === g.t.outId ? ' is-open' : ''}${g.stuck ? ' is-stuck' : ''}`}
            aria-label={g.stuck ? 'Leads nowhere: add a next step' : 'Add next step'} title={g.stuck ? 'Leads nowhere: add a next step' : 'Add next step'}
            style={{ left: g.x, top: g.y }}
            onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => addAt(g.t, ev)}
          >
            <Icon name="add" size={14} />
          </button>
        ))}

        {graph.steps.map((s) => (
          <StepCard
            key={s.id} step={s} selected={selectedId === s.id} errors={errorsByStep[s.id] ?? 0} warning={warnByStep.has(s.id)}
            active={trace?.active === s.id} visited={!!trace?.visited.has(s.id)} dimmed={!!trace && !trace.visited.has(s.id)}
            onPointerDown={(e) => startDrag(e, s)} onMeasure={onMeasure}
            onPortDown={onConnect ? (e, outId) => startLink(e, s, outId) : undefined}
            unlinked={s.type !== 'start' && !linked.has(s.id)}
            drop={link?.over === s.id ? (link.ok ? 'ok' : 'bad') : undefined}
          />
        ))}
      </div>

      <div className="fb-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <Tooltip content="Zoom in" placement="right" portal><button type="button" aria-label="Zoom in" onClick={() => apiRef.current?.zoomBy(1.2)}><Icon name="add" size={16} /></button></Tooltip>
        <span className="fb-zoom__pct">{Math.round(view.k * 100)}%</span>
        <Tooltip content="Zoom out" placement="right" portal><button type="button" aria-label="Zoom out" onClick={() => apiRef.current?.zoomBy(1 / 1.2)}><span className="fb-zoom__minus" /></button></Tooltip>
        <Tooltip content="Fit to view" placement="right" portal><button type="button" aria-label="Fit to view" onClick={fit}><Icon name="expand" size={16} /></button></Tooltip>
        {onTidy && <Tooltip content="Tidy up the layout" placement="right" portal><button type="button" aria-label="Tidy up layout" onClick={onTidy}><Icon name="broom" size={16} /></button></Tooltip>}
      </div>
    </div>
  )
}

// ---------- one step on the canvas ----------

type CardProps = {
  step: Step; selected: boolean; errors: number; warning: boolean; active: boolean; visited: boolean; dimmed: boolean
  onPointerDown: (e: React.PointerEvent) => void
  onMeasure: (id: string, m: Measure) => void
  onPortDown?: (e: React.PointerEvent, outId: string) => void
  /** Not reachable from Start yet. */
  unlinked?: boolean
  /** A link being dragged is over this step: allowed or not. */
  drop?: 'ok' | 'bad'
}

function StepCard({ step: s, selected, errors, warning, active, visited, dimmed, onPointerDown, onMeasure, onPortDown, unlinked, drop }: CardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef('')
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const outs: Record<string, number> = {}
      el.querySelectorAll<HTMLElement>('[data-out]').forEach((p) => { outs[p.dataset.out!] = p.offsetTop + p.offsetHeight / 2 })
      const m = { h: el.offsetHeight, outs }
      const key = JSON.stringify(m)
      if (key !== last.current) { last.current = key; onMeasure(s.id, m) }
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  })

  const meta = stepMeta[s.type]
  const d = s.data
  const cls = ['fb-step', `fb-step--${s.type}`, `tone-${meta.tone}`, selected && 'is-selected', errors > 0 && 'has-error', active && 'is-active', visited && 'is-visited', dimmed && 'is-dimmed', unlinked && 'is-unlinked', drop && `is-drop-${drop}`].filter(Boolean).join(' ')

  if (s.type === 'start') {
    return (
      <div ref={ref} className={cls} style={{ left: s.x, top: s.y, width: NODE_W }} onPointerDown={onPointerDown}>
        <div className="fb-step__head">
          <span className="fb-chip"><Icon name="play" size={14} /></span>
          <span className="fb-step__titles"><span className="fb-step__kind">Trigger</span></span>
          {errors > 0 && <span className="fb-step__badge">{errors}</span>}
        </div>
        {/* Trigger (Figma 46:415): the box is the output, its connector on the card edge beside it, like Message */}
        <div className="fb-step__body">
          <div className={`fb-msg-out${s.outs[0]?.to ? '' : ' is-empty'}`} data-out={s.outs[0]?.id}>
            <div className="fb-trigger">The chat is opened</div>
            {s.outs[0] && <span className="fb-port__dot" onPointerDown={onPortDown ? (e) => onPortDown(e, s.outs[0].id) : undefined} title="Drag onto a step to connect" />}
          </div>
        </div>
      </div>
    )
  }

  const field = fieldById(d.saveTo)
  return (
    <div ref={ref} className={cls} style={{ left: s.x, top: s.y, width: NODE_W }} onPointerDown={onPointerDown}>
      <span className="fb-step__in" />
      <div className="fb-step__head">
        <span className="fb-chip"><Icon name={meta.icon} size={14} /></span>
        <span className="fb-step__titles"><span className="fb-step__kind">{meta.cardLabel ?? meta.label}</span></span>
        {unlinked && <Tooltip content="Not connected" portal><span className="fb-step__unlinked" aria-label="Not connected"><Icon name="alerttriangle" size={14} /></span></Tooltip>}
        {errors > 0 ? (
          <Tooltip content={`${errors} ${errors === 1 ? 'thing needs' : 'things need'} fixing`} portal><span className="fb-step__badge">{errors}</span></Tooltip>
        ) : warning ? <Tooltip content="Check the saved field" portal><span className="fb-step__warn"><Icon name="alerttriangle" size={14} /></span></Tooltip> : null}
      </div>
      <div className="fb-step__body">
        {(s.type === 'buttons' || s.type === 'question') && (
          d.text?.trim() ? <div className="fb-bubble">{d.text}</div> : <div className="fb-bubble is-empty">Write a question…</div>
        )}
        {/* Message (Figma 37:1364): no output label; the bubble itself is the output, its connector on the card edge beside it */}
        {s.type === 'message' && (
          <div className={`fb-msg-out${s.outs[0]?.to ? '' : ' is-empty'}`} data-out={s.outs[0]?.id}>
            {d.text?.trim() ? <div className="fb-bubble">{d.text}</div> : <div className="fb-bubble is-empty">Write a message…</div>}
            {s.outs[0] && <span className="fb-port__dot" onPointerDown={onPortDown ? (e) => onPortDown(e, s.outs[0].id) : undefined} title="Drag onto a step to connect" />}
          </div>
        )}
        {/* Condition (Figma 37:1253): a box per branch; each box is an output with its connector on the card edge */}
        {s.type === 'condition' && (
          <ConditionCard step={s} out={(i) => {
            const o = s.outs[i]
            return {
              attrs: { 'data-out': o?.id },
              className: `fb-cc__box--out${o?.to ? '' : ' is-empty'}`,
              dot: o ? <span className="fb-port__dot" onPointerDown={onPortDown ? (e) => onPortDown(e, o.id) : undefined} title="Drag onto a step to connect" /> : null,
            }
          }} />
        )}
        {s.type === 'aiAgent' && (
          <>
            <div className="fb-line">Replies to the user and resolves what it can.</div>
            <EscalatesTo mode={d.mode} ids={d.agents ?? []} />
          </>
        )}
        {s.type === 'assign' && (
          <>
            <div className="fb-line">Connects the user with an agent.</div>
            <AssignTo mode={d.mode} ids={d.agents ?? []} />
          </>
        )}
        {s.type === 'end' && <div className="fb-line">{d.text?.trim() ? `“${d.text}”` : 'Closes the chat'}</div>}
      </div>
      {s.outs.length > 0 && s.type !== 'condition' && s.type !== 'message' && (
        <div className="fb-ports">
          {s.outs.map((o, i) => (
            <div key={o.id} data-out={o.id} className={`fb-port${o.to ? '' : ' is-empty'}${o.fallback ? ' is-fallback' : ''}`}>
              <span className="fb-port__label">
                {s.type === 'condition' ? <b>{conditionOutName(s, i) === 'Else if' ? `Else if ${i}` : conditionOutName(s, i)}</b>
                  : s.type === 'buttons' ? <>{o.id === d.catchAll && <Icon name="text" size={14} />}{buttonLabel(s, o)}</>
                  : s.type === 'question' ? 'Answer' : 'Then'}
              </span>
              <span className="fb-port__dot" onPointerDown={onPortDown ? (e) => onPortDown(e, o.id) : undefined} title="Drag onto a step to connect" />
            </div>
          ))}
        </div>
      )}
      {/* Who has the chat once the flow stops: only End chat closes it */}
      {meta.ending && <div className="fb-step__end">{s.type === 'end' ? 'Chat closes' : s.type === 'aiAgent' ? 'AI agent takes over' : 'Agent takes over'}</div>}
      {/* Buttons (Figma 22:40): where the reply is saved sits in its own footer, after the options */}
      {field && (s.type === 'buttons' || s.type === 'question') && (
        <div className="fb-step__saved"><span className="fb-step__saved-label">Reply saved to</span><span className="fb-field-chip" title={field.label}><Icon name={fieldTypeIcon[field.type]} size={14} /><span className="fb-field-chip__label">{field.label}</span></span></div>
      )}
    </div>
  )
}

/** AI agent card: who it escalates to — the unassigned queue, or the agents as overlapping avatars (up to 3, then +N). */
function EscalatesTo({ mode, ids }: { mode?: string; ids: string[] }) {
  const list = ids.map(agentById).filter(Boolean)
  const names = list.map((a) => a!.name).join(', ')
  return (
    <div className="fb-escalate" title={mode === 'unassigned' ? undefined : names || undefined}>
      <span className="fb-escalate__label">Unresolved chats go to:</span>
      {mode === 'unassigned' ? <b>Unassigned queue</b> : list.length === 0 ? <span className="fb-escalate__none">No one yet</span> : (
        <>
          <span className="fb-route__avatars fb-escalate__avatars">{list.slice(0, 3).map((a) => <Avatar key={a!.id} initial={a!.initial} color={a!.color} size="small" />)}</span>
          {list.length > 3 && <span className="fb-escalate__more">+{list.length - 3}</span>}
          {mode === 'one' && <b>{list[0]!.name}</b>}
        </>
      )}
    </div>
  )
}

/** Assign card: "Round robin:" with overlapping avatars (up to 3, then +N), or "One agent:" with their avatar and name. */
function AssignTo({ mode, ids }: { mode?: string; ids: string[] }) {
  const list = ids.map(agentById).filter(Boolean)
  const one = mode === 'one'
  return (
    <div className="fb-escalate" title={list.map((a) => a!.name).join(', ') || undefined}>
      <span className="fb-escalate__label">{one ? 'One agent:' : 'Round robin:'}</span>
      {list.length === 0 ? <span className="fb-escalate__none">No one yet</span> : (
        <>
          <span className="fb-route__avatars fb-escalate__avatars">{(one ? list.slice(0, 1) : list.slice(0, 3)).map((a) => <Avatar key={a!.id} initial={a!.initial} color={a!.color} size="small" />)}</span>
          {!one && list.length > 3 && <span className="fb-escalate__more">+{list.length - 3}</span>}
          {one && <b>{list[0]!.name}</b>}
        </>
      )}
    </div>
  )
}

function RouteSummary({ mode, ids }: { mode?: string; ids: string[] }) {
  const list = ids.map(agentById).filter(Boolean)
  if (list.length === 0) return <div className="fb-line is-empty">{mode === 'one' ? 'Pick an agent…' : 'Pick agents for the round robin…'}</div>
  return (
    <div className="fb-route">
      <span className="fb-route__avatars">{list.slice(0, 4).map((a) => <Avatar key={a!.id} initial={a!.initial} color={a!.color} size="small" />)}</span>
      <span>{mode === 'one' ? list[0]!.name : `Round robin · ${list.length} agent${list.length > 1 ? 's' : ''}`}</span>
    </div>
  )
}
