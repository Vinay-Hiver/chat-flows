// Admin › Shared Inbox › Chat-Support › Custom fields: the table of fields, then "Add a custom field" → pick a type → the form
// with a preview of what agents will see. Fields created from the flow builder's side sheet show here too.
import { useState } from 'react'
import { Icon } from '../../icons/Icon'
import { Button } from '../../components/Button'
import { Switch } from '../../components/Switch'
import { Table } from '../../components/Table'
import { PageBar } from '../SharedInboxes/SharedInboxesPage'
import { FIELD_TYPES, FieldFields, FieldPreview, FieldTypePicker, useFieldDraft } from './CustomFieldForm'
import { fieldTypeLabel, setFieldEnabled, useCustomFields } from './model'
import type { FieldType } from './model'
import './FlowBuilder.css'

type View = { kind: 'list' } | { kind: 'pick' } | { kind: 'form'; type: FieldType }

export function CustomFieldsPage() {
  const fields = useCustomFields()
  const [view, setView] = useState<View>({ kind: 'list' })
  const [toast, setToast] = useState(false)

  if (view.kind === 'pick') {
    return (
      <div className="hot-shared-inboxes__page">
        <BackBar title="Add custom field" onBack={() => setView({ kind: 'list' })} />
        <div className="cf-page fb-scrollable">
          <h3 className="cf-page__title">Select a field type</h3>
          <FieldTypePicker layout="grid" onPick={(type) => setView({ kind: 'form', type })} />
        </div>
      </div>
    )
  }
  if (view.kind === 'form') {
    return <FieldPage key={view.type} type={view.type} onBack={() => setView({ kind: 'pick' })} onCancel={() => setView({ kind: 'list' })} onSaved={() => { setView({ kind: 'list' }); setToast(true) }} />
  }

  return (
    <div className="hot-shared-inboxes__page">
      <PageBar title="Custom Fields" action={<Button variant="primary" size="sm" onClick={() => setView({ kind: 'pick' })}>Add a custom field</Button>} />
      <div className="cf-page fb-scrollable">
        <div className="cf-page__intro">
          <h3>View and create custom fields</h3>
          <p>Create and view custom fields to gather specific information and enable efficient conversation prioritization</p>
        </div>
        <Table
          aria-label="Custom fields" rows={fields} getRowId={(f) => f.id}
          columns={[
            { key: 'label', header: 'Field Name', width: '22%', render: (f) => f.label },
            { key: 'type', header: 'Type', width: '16%', render: (f) => fieldTypeLabel[f.type] },
            { key: 'description', header: 'Description', render: (f) => f.description || (f.options ? f.options.join(', ') : 'No description') },
            { key: 'enabled', header: '', width: '80px', render: (f) => <span className="cf-switch"><Switch checked={f.enabled !== false} onChange={(e) => setFieldEnabled(f.id, e.target.checked)} aria-label={`${f.label} on`} /></span> },
          ]}
        />
      </div>
      {toast && (
        <div className="cf-toast" role="status">
          <Icon name="rightwithcircle" size={16} />Custom field created successfully
          <button type="button" aria-label="Dismiss" onClick={() => setToast(false)}><Icon name="close" size={14} /></button>
        </div>
      )}
    </div>
  )
}

function BackBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="cf-backbar">
      <Button variant="ghost" size="sm" iconOnly aria-label="Back" onClick={onBack}><Icon name="arrowback" size={16} /></Button>
      <h2>{title}</h2>
    </header>
  )
}

function FieldPage({ type, onBack, onCancel, onSaved }: { type: FieldType; onBack: () => void; onCancel: () => void; onSaved: () => void }) {
  const { d, setD, valid, save } = useFieldDraft(type)
  const label = FIELD_TYPES.find((t) => t.type === type)!.label
  return (
    <div className="hot-shared-inboxes__page">
      <BackBar title={`${label} field`} onBack={onBack} />
      <div className="cf-form-page">
        <div className="cf-form fb-scrollable">
          <FieldFields type={type} d={d} setD={setD} infoLabel="Show as an info icon to the agent" />
        </div>
        <FieldPreview type={type} />
      </div>
      <footer className="cf-form-foot">
        <Button variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" size="sm" disabled={!valid} onClick={() => { save(); onSaved() }}>Save</Button>
      </footer>
    </div>
  )
}
