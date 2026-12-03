// Analytics › Chat flows: only what PRD §7 "See how flows perform" asks for, laid out like chat-nps Analytics.
// - Per flow (pick it at the top; the cards show it) and per branch: chats started, completed, dropped and handed to a person.
// - Who resolved the chats (the flow, the AI agent or a person), as counts (§2, §6) and as a filter (§7).
// - Saved custom field values usable as a filter.
import { useState } from 'react'
import { Table } from '../../components/Table'
import type { TableColumn } from '../../components/Table'
import { Icon } from '../../icons/Icon'
import type { IconName } from '../../icons/iconData'
import { currentFlows } from '../Flows/FlowsPage'
import { fieldById, stepById, stepMeta } from '../Flows/model'
import type { Graph, Step } from '../Flows/model'
import { TODAY, branchName, branchRule, chatsFor, reportFields, stepLabel } from './flowAnalyticsData'
import type { FlowChat, ResolvedBy } from './flowAnalyticsData'
import { Select } from './Select'
import './FlowAnalytics.css'

const DAY = 86_400_000
const RANGES = [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]
const RESOLVED: { value: ResolvedBy | 'all'; label: string }[] = [
  { value: 'all', label: 'Resolved by: Anyone' }, { value: 'flow', label: 'Resolved by: Flow' }, { value: 'ai', label: 'Resolved by: AI agent' }, { value: 'person', label: 'Resolved by: Person' },
]

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0)
const fmt = (n: number) => n.toLocaleString('en-US')
const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/** Started, completed, dropped and handed to a person, for a set of chats. */
function summarise(list: FlowChat[]) {
  let dropped = 0, handed = 0
  for (const c of list) { if (c.droppedAt) dropped++; if (c.handed) handed++ }
  return { started: list.length, completed: list.length - dropped, dropped, handed }
}
type Summary = ReturnType<typeof summarise>

/** Count with its share of chats started, e.g. "412 (46%)". */
const share = (n: number, of: number) => <>{fmt(n)} <span className="ap-muted">({pct(n, of)}%)</span></>

const countColumns = <T extends Summary>(): TableColumn<T>[] => [
  { key: 'started', header: 'Started', render: (r) => fmt(r.started) },
  { key: 'completed', header: 'Completed', render: (r) => share(r.completed, r.started) },
  { key: 'dropped', header: 'Dropped', render: (r) => share(r.dropped, r.started) },
  { key: 'handed', header: 'Handed to a person', render: (r) => share(r.handed, r.started) },
]

function SummaryCard({ tone, icon, title, value, sub }: { tone: 'all' | 'promoter' | 'passive' | 'detractor'; icon: IconName; title: string; value: string; sub?: string }) {
  return (
    <div className={`ap-card ap-card--${tone} fa-card`}>
      <span className="ap-card__face" aria-hidden="true"><Icon name={icon} size={24} /></span>
      <span className="ap-card__body">
        <span className="ap-card__title">{title}</span>
        <span className="ap-card__value">{value}</span>
        {sub && <span className="ap-card__delta">{sub}</span>}
      </span>
    </div>
  )
}

/** Steps in the order users meet them: from Start down, each step's branches in canvas order. Unconnected steps go last. */
function flowOrder(g: Graph): Step[] {
  const seen = new Set<string>()
  const queue = g.steps.filter((st) => st.type === 'start')
  const out: Step[] = []
  while (queue.length) {
    const st = queue.shift()!
    if (seen.has(st.id)) continue
    seen.add(st.id)
    out.push(st)
    for (const o of st.outs) { const next = o.to ? stepById(g, o.to) : undefined; if (next && !seen.has(next.id)) queue.push(next) }
  }
  return [...out, ...g.steps.filter((st) => !seen.has(st.id))]
}

export function FlowAnalytics({ inbox }: { inbox: string }) {
  const flows = currentFlows().filter((f) => f.saved)
  const [flowId, setFlowId] = useState(() => (flows.find((f) => f.live) ?? flows[0])?.id ?? '')
  const [range, setRange] = useState('30')
  const [resolved, setResolved] = useState<ResolvedBy | 'all'>('all')
  const [filterField, setFilterField] = useState('none')
  const [filterValue, setFilterValue] = useState('')

  const to = TODAY.getTime()
  const from = to - Number(range) * DAY
  const field = fieldById(filterField)
  // Inbox (left panel), date, resolved by and custom field apply to everything; the flow picker narrows to one flow.
  const filtered = chatsFor(flows).filter((c) =>
    c.at > from && c.at <= to
    && (inbox === 'all' || c.inbox === inbox)
    && (resolved === 'all' || c.resolvedBy === resolved)
    && (!field || !filterValue || c.fields[field.id] === filterValue))
  const list = filtered.filter((c) => c.flowId === flowId)
  const s = summarise(list)
  const g = flows.find((f) => f.id === flowId)?.saved

  // Per branch of the picked flow: each button and condition branch
  type BranchRow = { id: string; stepId: string } & Summary
  const branchRows: BranchRow[] = g ? flowOrder(g)
    .filter((st) => st.type === 'buttons' || st.type === 'condition')
    .flatMap((st) => st.outs.filter((o) => !o.fallback).map((o) => ({ id: o.id, stepId: st.id, ...summarise(list.filter((c) => c.outs.includes(o.id))) }))) : []
  const branchColumns: TableColumn<BranchRow>[] = [
    { key: 'branch', header: 'Branch', render: (r) => {
      const st = stepById(g!, r.stepId)!
      return <span className="fa-step"><span className="fa-step__icon"><Icon name={stepMeta[st.type].icon} size={14} /></span><span className="fa-step__text"><span className="fa-step__title">{branchName(st, r.id)}</span><span className="fa-step__sub">{branchRule(st, r.id) ?? stepLabel(st)}</span></span></span>
    } },
    ...countColumns<BranchRow>(),
  ]

  // Who resolved the chats (PRD §2, §6): the flow (an end step), the AI agent or a person
  type ResolvedRow = { id: ResolvedBy; label: string; count: number }
  const resolvedRows: ResolvedRow[] = ([['flow', 'Flow'], ['ai', 'AI agent'], ['person', 'Person']] as const)
    .map(([id, label]) => ({ id, label, count: list.filter((c) => c.resolvedBy === id).length }))
  const resolvedColumns: TableColumn<ResolvedRow>[] = [
    { key: 'by', header: 'Resolved by', render: (r) => r.label },
    { key: 'chats', header: 'Chats', render: (r) => share(r.count, s.started) },
  ]

  const fields = reportFields()
  return (
    <div className="ap-main">
      <div className="ap-head">
        <h1 className="ap-title">Chat flows</h1>
        <div className="ap-head__tools">
          <span className="fa-flowpick"><span className="fa-flowpick__label">Chat flow:</span><Select icon="flows" value={flowId} options={flows.map((f) => ({ value: f.id, label: f.name }))} onChange={setFlowId} label="Flow" /></span>
          <Select icon="calander" value={range} options={RANGES} onChange={setRange} label="Date range" text={`${fmtDay(from + 1)} - ${fmtDay(to)}`} />
        </div>
      </div>

      <div className="fa-filters">
        <span className="fa-filters__label">Filter by</span>
        <Select icon="assigned" value={resolved} options={RESOLVED} onChange={(v) => setResolved(v as ResolvedBy | 'all')} label="Resolved by" full />
        <Select icon="text" value={filterField} options={[{ value: 'none', label: 'Custom field: Any' }, ...fields.map((f) => ({ value: f.id, label: f.label }))]} onChange={(v) => { setFilterField(v); setFilterValue(fieldById(v)?.options?.[0] ?? '') }} label="Custom field" full />
        {field && <Select value={filterValue} options={(field.options ?? []).map((o) => ({ value: o, label: o }))} onChange={setFilterValue} label={field.label} full />}
      </div>

      <section className="ap-section" aria-labelledby="fa-summary">
        <h2 id="fa-summary" className="ap-section__title">Summary</h2>
        <div className="ap-cards">
          <SummaryCard tone="all" icon="play" title="Chats started" value={fmt(s.started)} />
          <SummaryCard tone="promoter" icon="rightwithcircle" title="Completed" value={`${pct(s.completed, s.started)}%`} sub={`${fmt(s.completed)} chats`} />
          <SummaryCard tone="detractor" icon="close" title="Dropped" value={`${pct(s.dropped, s.started)}%`} sub={`${fmt(s.dropped)} chats`} />
          <SummaryCard tone="passive" icon="assigned" title="Handed to a person" value={`${pct(s.handed, s.started)}%`} sub={`${fmt(s.handed)} chats`} />
        </div>
      </section>

      <section className="ap-section" aria-labelledby="fa-resolved">
        <h2 id="fa-resolved" className="ap-section__title">Resolved by</h2>
        <div className="ap-table"><Table aria-label="Resolved by" columns={resolvedColumns} rows={resolvedRows} getRowId={(r) => r.id} /></div>
      </section>

      {g && (
        <section className="ap-section" aria-labelledby="fa-branches">
          <h2 id="fa-branches" className="ap-section__title">By branch</h2>
          {branchRows.length
            ? <div className="ap-table"><Table aria-label="By branch" columns={branchColumns} rows={branchRows} getRowId={(r) => r.id} /></div>
            : <p className="ap-foot">This flow has no buttons or conditions.</p>}
        </section>
      )}
    </div>
  )
}
