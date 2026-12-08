// Customers › Manage account fields / Manage contact fields: the fields list, from the product screens.
import { useState } from 'react'
import { Button } from '../../components/Button'
import { Checkbox } from '../../components/Checkbox'
import { Input } from '../../components/Input'
import { Table } from '../../components/Table'
import type { TableColumn } from '../../components/Table'
import { Icon } from '../../icons/Icon'
import { HiverLogo } from '../../patterns/MainNav/MainNav'
import { ACCOUNT_FIELDS, CONTACT_FIELDS } from './customerFields'
import type { CustomerField } from './customerFields'

export function ManageFields({ object, onBack }: { object: 'account' | 'contact'; onBack: () => void }) {
  const isAccount = object === 'account'
  const [fields, setFields] = useState<CustomerField[]>(() => (isAccount ? ACCOUNT_FIELDS : CONTACT_FIELDS))
  const [query, setQuery] = useState('')
  const shown = fields.filter((f) => f.label.toLowerCase().includes(query.trim().toLowerCase()))
  const setShow = (id: string, show: boolean) => setFields((l) => l.map((f) => (f.id === id ? { ...f, show } : f)))
  const columns: TableColumn<CustomerField>[] = [
    { key: 'label', header: 'Field name', width: '18%', render: (f) => f.label },
    { key: 'type', header: 'Type', width: '11%', render: (f) => f.type },
    { key: 'description', header: 'Description', width: '28%', render: (f) => f.description ?? <span className="cust-muted">---</span> },
    { key: 'source', header: 'Data source', width: '16%', render: () => <span className="cust-source"><span className="cust-source__logo"><HiverLogo /></span>Hiver</span> },
    {
      key: 'show', header: 'Show in conversations', align: 'center',
      render: (f) => <Checkbox checked={f.show} disabled={f.system} aria-label={`Show ${f.label} in conversations`} onChange={(e) => setShow(f.id, e.target.checked)} />,
    },
  ]
  const noun = isAccount ? 'account' : 'contact'
  return (
    <div className="cust-fields">
      <nav className="cust-crumbs cust-fields__crumbs" aria-label="Breadcrumb">
        <span className="cust-crumbs__item">
          <button type="button" onClick={onBack}><Icon name={isAccount ? 'building' : 'user'} size={16} />{isAccount ? 'Accounts' : 'Contacts'}</button>
        </span>
        <span className="cust-crumbs__item"><Icon name="chevronright" size={14} /><span aria-current="page">Manage {noun} fields</span></span>
      </nav>
      <section className="cust-fields__card" aria-labelledby="cust-fields-title">
        <header className="cust-fields__head">
          <h1 id="cust-fields-title" className="cust-fields__title">{isAccount ? 'Account' : 'Contact'} fields</h1>
          <p className="cust-fields__sub">Create and manage {noun}s fields</p>
        </header>
        <div className="cust-fields__bar">
          <span className="cust-fields__search"><Input search size="sm" fullWidth placeholder={`Search ${noun}s fields`} aria-label={`Search ${noun} fields`} value={query} onChange={(e) => setQuery(e.target.value)} /></span>
          <Button variant="secondary" size="sm" iconLeft={<Icon name="add" size={16} />}>Add {noun} field</Button>
        </div>
        <div className="cust-fields__table">
          <Table aria-label={`${isAccount ? 'Account' : 'Contact'} fields`} columns={columns} rows={shown} getRowId={(f) => f.id} />
        </div>
      </section>
    </div>
  )
}
