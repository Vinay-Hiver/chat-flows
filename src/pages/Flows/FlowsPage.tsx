// Admin › Shared Inbox › Chat-Support › Flows: the list of chat flows, creating one (straight into the builder, as Chat Flow N), and the full-screen builder.
import { useState } from 'react'
import { Icon } from '../../icons/Icon'
import { Button } from '../../components/Button'
import { Modal, ModalText } from '../../components/Modal'
import { Switch } from '../../components/Switch'
import { Table } from '../../components/Table'
import { Tag } from '../../components/Tag'
import { Tooltip } from '../../components/Tooltip'
import { PageBar } from '../SharedInboxes/SharedInboxesPage'
import { FlowBuilder as FreeFlowBuilder } from './free/FlowBuilder'
import { saveFlowTest } from './flowTest'
import { customFields, sameGraph, seedFlows, templateGraph, uid, validate } from './model'
import type { Flow } from './model'
import './FlowBuilder.css'

/** The signed-in admin, who saves flows in this prototype. */
const CURRENT_USER = 'John Cole'

// Kept outside the component so flows survive switching to another settings page and back.
let store: Flow[] = seedFlows()
/** The flows as they are now (Analytics reads them for the Chat flows report). */
export const currentFlows = () => store
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** `tree` (default) lays the flow out top to bottom; `free` is the drag-anywhere canvas. */
export type FlowsVariant = 'tree' | 'free'

export function FlowsPage({ variant = 'free' }: { variant?: FlowsVariant }) {
  const [flows, setFlowsState] = useState<Flow[]>(store)
  const setFlows = (fn: (f: Flow[]) => Flow[]) => setFlowsState((f) => (store = fn(f)))
  const [openId, setOpenId] = useState<string | null>(null)
  // Which builder an open flow shows in; the switch in the builder's top bar changes it and keeps the draft.
  const [layout, setLayout] = useState<FlowsVariant>(variant)
  const [switched, setSwitched] = useState(false)
  const [deleting, setDeleting] = useState<Flow | null>(null)
  // Turning a flow on changes what every new chat sees, so it's confirmed first. Turning off isn't.
  const [confirmOn, setConfirmOn] = useState<Flow | null>(null)
  // Test flow: the chat widget opens in a new tab running the flow that's on (its saved version, as customers get it).
  // The chat syncs with Conversations here.
  const liveFlow = flows.find((f) => f.live)
  const testFlow = () => {
    if (!liveFlow) return
    saveFlowTest({ name: liveFlow.name, graph: liveFlow.saved ?? liveFlow.draft, fields: customFields })
    window.open('/chat-interaction?flow=1', '_blank')
  }

  const patch = (id: string, p: Partial<Flow>) => setFlows((list) => list.map((f) => (f.id === id ? { ...f, ...p } : f)))
  const turnOn = (id: string, on: boolean) => setFlows((list) => list.map((f) => (f.id === id ? { ...f, live: on } : on ? { ...f, live: false } : f)))

  // Create flow: no modal. A blank flow (just the Trigger) opens in the builder as "Chat Flow N"; rename it in the top bar any time.
  const createFlow = () => {
    let n = flows.length + 1
    while (flows.some((f) => f.name === `Chat Flow ${n}`)) n++
    const f: Flow = { id: uid('f'), name: `Chat Flow ${n}`, draft: templateGraph('blank'), saved: null, live: false, editedAt: today() }
    setFlows((l) => [...l, f])
    setLayout('free'); setSwitched(false)
    setOpenId(f.id)
  }

  const open = flows.find((f) => f.id === openId)
  if (open) {
    // Tree view is off for now: every flow opens on the free canvas.
    const Builder = FreeFlowBuilder
    return (
      <Builder
        key={`${open.id}-${layout}`} flow={open} layout={layout} switched={switched} onLayout={(l) => { setSwitched(true); setLayout(l) }}
        onDraft={(draft, name) => patch(open.id, { draft, name })}
        onSave={(graph, name) => patch(open.id, { saved: graph, draft: graph, name, editedAt: today(), editedBy: CURRENT_USER })}
        onTurnOn={() => turnOn(open.id, true)}
        onExit={() => { setOpenId(null); setSwitched(false) }}
      />
    )
  }

  return (
    <div className="hot-shared-inboxes__page">
      <PageBar title="Flows" action={(
        <span className="fl-actions">
          {liveFlow
            ? <Button variant="secondary" size="sm" iconLeft={<Icon name="play" size={16} />} onClick={testFlow}>Test flow</Button>
            : <Tooltip content="Turn a flow on to test it" portal><span><Button variant="secondary" size="sm" iconLeft={<Icon name="play" size={16} />} disabled>Test flow</Button></span></Tooltip>}
          <Button variant="primary" size="sm" iconLeft={<Icon name="add" size={16} />} onClick={createFlow}>Create flow</Button>
        </span>
      )} />
      <div className="fl-body fb-scrollable" style={{ overflowY: 'auto' }}>
        <div className="fl-note"><Icon name="info" size={14} />A flow runs after the pre-chat form and routes chats to the AI agent or a team member. Only one flow can be active on the widget at a time.</div>
        <Table
          aria-label="Flows" rows={flows} getRowId={(f) => f.id} onRowClick={(f) => setOpenId(f.id)}
          rowActions={[{ icon: 'edit', label: 'Edit', onClick: (f) => setOpenId(f.id) }, { icon: 'delete', label: 'Delete', onClick: (f) => setDeleting(f) }]}
          columns={[
            {
              key: 'name', header: 'Name', width: 640, render: (f) => (
                <span className="fl-name">{f.name}{f.saved && !sameGraph(f.saved, f.draft) && <Tag>Unsaved changes</Tag>}{!f.saved && <Tag color="yellow">Draft</Tag>}</span>
              ),
            },
            {
              key: 'status', header: 'Status', width: '22%', render: (f) => {
                const blocked = !f.saved || validate(f.saved).some((i) => i.severity === 'error')
                const sw = (
                  <span className="fl-status" onClick={(e) => e.stopPropagation()}>
                    <Switch checked={f.live} disabled={blocked && !f.live} onChange={(e) => (e.target.checked ? setConfirmOn(f) : turnOn(f.id, false))} aria-label={f.live ? `Turn off ${f.name}` : `Turn on ${f.name}`} />
                  </span>
                )
                return blocked && !f.live ? <Tooltip content="Save a finished version of this flow before turning it on" portal>{sw}</Tooltip> : sw
              },
            },
            { key: 'edited', header: 'Last updated by', width: '18%', render: (f) => (f.saved ? (f.editedBy ? `${f.editedBy}, ${f.editedAt}` : f.editedAt) : '—') },
            { key: 'actions', header: '', width: 88, render: () => null },
          ]}
        />
      </div>

      {confirmOn && (
        <div className="fb-scrim"><Modal title={`Enable the ‘${confirmOn.name}’ flow?`} onClose={() => setConfirmOn(null)}
          actions={<><Button variant="secondary" size="sm" onClick={() => setConfirmOn(null)}>Cancel</Button><Button variant="primary" size="sm" onClick={() => { turnOn(confirmOn.id, true); setConfirmOn(null) }}>Enable</Button></>}>
          <ModalText>This flow will run for new chats as soon as you enable it. Chats already in progress won’t be affected.</ModalText>
        </Modal></div>
      )}
      {deleting && (
        <div className="fb-scrim"><Modal title="Delete flow?" icon={<Icon name="delete" size={16} />} onClose={() => setDeleting(null)}
          actions={<><Button variant="secondary" size="sm" onClick={() => setDeleting(null)}>Cancel</Button><Button variant="error" size="sm" onClick={() => { setFlows((l) => l.filter((f) => f.id !== deleting.id)); setDeleting(null) }}>Delete</Button></>}>
          <ModalText>‘{deleting.name}’ will be deleted.{deleting.live ? ' It’s on now, so the widget goes back to the pre-chat form, then the AI agent or a person.' : ''} Chats already in it finish as they are.</ModalText>
        </Modal></div>
      )}
    </div>
  )
}
