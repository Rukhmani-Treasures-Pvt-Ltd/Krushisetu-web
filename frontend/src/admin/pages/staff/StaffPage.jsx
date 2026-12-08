import { useState } from 'react'
import { KeyRound, MoreHorizontal, Pencil, Power, ShieldCheck, Trash2, UserCheck, UserPlus, Users } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { confirmAction } from '../../lib/confirm.js'
import { getDb, insertRecord, nextId, removeRecord, updateRecord, useDb } from '../../lib/db.js'
import { dateTime, fmt } from '../../lib/format.js'
import { useAdmin } from '../../lib/session.js'
import { toast } from '../../lib/toast.js'
import { Avatar, Button } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { Field, Input, Select } from '../../ui/Form.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu, Modal } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

function StaffDialog({ member, onClose }) {
  const db = useDb()
  const [form, setForm] = useState(() => member ?? { name: '', email: '', phone: '', role: 'operations', status: 'active' })
  const [errors, setErrors] = useState({})
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  function save() {
    const next = {}
    if (!form.name.trim()) next.name = 'Enter a name'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email'
    else if (db.staff.some((s) => s.email.toLowerCase() === form.email.trim().toLowerCase() && s.id !== member?.id)) next.email = 'This email is already used'
    if (!/^[6-9]\d{9}$/.test(form.phone)) next.phone = 'Enter a 10-digit mobile number'
    setErrors(next)
    if (Object.keys(next).length) return
    const fields = { ...form, name: form.name.trim(), email: form.email.trim().toLowerCase() }
    if (member) {
      updateRecord('staff', member.id, fields)
      toast(`${fields.name} updated`)
    } else {
      insertRecord('staff', { ...fields, id: nextId('staff', 'ST', 3), createdAt: new Date().toISOString(), lastLogin: '' })
      toast(`Invite sent to ${fields.email}`)
    }
    onClose()
  }

  const locked = member?.role === 'super_admin'
  return (
    <Modal
      open
      onClose={onClose}
      title={member ? `Edit ${member.name}` : 'Add Staff Member'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{member ? 'Save Changes' : 'Send Invite'}</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full Name" required error={errors.name} className="sm:col-span-2">
          {({ id, invalid }) => <Input id={id} invalid={invalid} value={form.name} onChange={set('name')} />}
        </Field>
        <Field label="Work Email" required error={errors.email}>
          {({ id, invalid }) => <Input id={id} invalid={invalid} type="email" value={form.email} onChange={set('email')} placeholder="name@krushisetu.in" />}
        </Field>
        <Field label="Mobile" required error={errors.phone}>
          {({ id, invalid }) => <Input id={id} invalid={invalid} inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })} />}
        </Field>
        <Field label="Role" hint={db.roles.find((r) => r.id === form.role)?.description}>
          {({ id }) => <Select id={id} disabled={locked} options={db.roles.map((r) => [r.id, r.name])} value={form.role} onChange={set('role')} />}
        </Field>
        <Field label="Status">
          {({ id }) => <Select id={id} disabled={locked} options={[['active', 'Active'], ['inactive', 'Inactive']]} value={form.status} onChange={set('status')} />}
        </Field>
      </div>
      {!member && <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">They get an email with a link to set their password.</p>}
    </Modal>
  )
}

// Staff / admin users: who can sign in to this panel and with which role.
export default function StaffPage() {
  const db = useDb()
  const me = useAdmin()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState(null)
  const adding = params.get('add') === '1'
  const roles = new Map(db.roles.map((r) => [r.id, r]))
  const closeAdd = () => setParams((p) => {
    const next = new URLSearchParams(p)
    next.delete('add')
    return next
  }, { replace: true })

  const menu = (s) => (
    <Menu
      label={`Actions for ${s.name}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'Edit', icon: Pencil, onClick: () => setEditing(s) },
        { label: 'Send Password Reset', icon: KeyRound, onClick: () => toast(`Password reset link sent to ${s.email}`) },
        s.id !== me?.id && s.role !== 'super_admin' && {
          label: s.status === 'active' ? 'Deactivate' : 'Activate', icon: Power,
          onClick: () => {
            updateRecord('staff', s.id, { status: s.status === 'active' ? 'inactive' : 'active' })
            toast(`${s.name} ${s.status === 'active' ? 'deactivated' : 'activated'}`)
          },
        },
        s.id !== me?.id && s.role !== 'super_admin' && {
          label: 'Remove', icon: Trash2, danger: true,
          onClick: async () => {
            const ok = await confirmAction({ title: `Remove ${s.name}?`, text: 'They will no longer be able to sign in to the admin panel.', danger: true, confirmLabel: 'Remove' })
            if (ok === false) return
            removeRecord('staff', s.id)
            toast(`${s.name} removed`)
          },
        },
      ]}
    />
  )

  return (
    <>
      <ListPage
        title="Staff / Admin Users"
        subtitle="People who can sign in to this admin panel."
        crumbs={[['Dashboard', '/admin'], ['Staff']]}
        actions={
          <Button icon={UserPlus} onClick={() => setParams({ add: '1' })}>
            Add Staff
          </Button>
        }
        noun="staff members"
        exportName="staff"
        rows={db.staff}
        stats={
          <StatGrid className="sm:grid-cols-3">
            <StatCard label="Total Staff" value={fmt(db.staff.length)} icon={Users} />
            <StatCard label="Active" value={fmt(db.staff.filter((s) => s.status === 'active').length)} icon={UserCheck} tone="teal" />
            <StatCard label="Roles" value={fmt(db.roles.length)} icon={ShieldCheck} tone="violet" />
          </StatGrid>
        }
        searchPlaceholder="Search by name, email or mobile…"
        searchText={(s) => `${s.name} ${s.email} ${s.phone}`}
        filters={[
          { key: 'role', label: 'Role', options: db.roles.map((r) => [r.id, r.name]), quick: true },
          { key: 'status', label: 'Status', options: [['active', 'Active'], ['inactive', 'Inactive']], quick: true },
        ]}
        columns={[
          {
            key: 'name', label: 'Name', sort: (s) => s.name, csv: (s) => s.name,
            render: (s) => (
              <span className="flex items-center gap-3">
                <Avatar name={s.name} />
                <span>
                  <span className="block font-semibold text-gray-900">
                    {s.name} {s.id === me?.id && <Pill tone="green">You</Pill>}
                  </span>
                  <span className="text-xs text-gray-500">{s.email}</span>
                </span>
              </span>
            ),
          },
          { key: 'phone', label: 'Mobile', render: (s) => `+91 ${s.phone}`, csv: (s) => s.phone },
          { key: 'role', label: 'Role', render: (s) => <Pill tone={s.role === 'super_admin' ? 'violet' : 'blue'}>{roles.get(s.role)?.name ?? s.role}</Pill>, sort: (s) => s.role, csv: (s) => roles.get(s.role)?.name },
          { key: 'lastLogin', label: 'Last Login', render: (s) => (s.lastLogin ? dateTime(s.lastLogin) : 'Invite pending'), sort: (s) => s.lastLogin, csv: (s) => s.lastLogin },
          { key: 'status', label: 'Status', render: (s) => <StatusBadge status={s.status} />, sort: (s) => s.status },
          { key: 'actions', label: 'Actions', render: menu, csv: false },
        ]}
      />
      {(adding || editing) && (
        <StaffDialog
          member={editing && getDb().staff.find((s) => s.id === editing.id)}
          onClose={() => {
            setEditing(null)
            if (adding) closeAdd()
          }}
        />
      )}
    </>
  )
}
