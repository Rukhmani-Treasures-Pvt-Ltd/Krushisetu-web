import { useState } from 'react'
import { MoreHorizontal, Pencil, Power, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { dateTime, fmt } from '../../lib/format.js'
import { saveStaff, setStaffActive } from '../../lib/live.js'
import { problem, useServer } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { Avatar, Button, Card, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Field, Input, Toggle } from '../../ui/Form.jsx'
import { Notice } from '../../ui/Live.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'
import { Menu, Modal } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const fieldNames = { name: 'name', email: 'email', phone: 'phone', password: 'password' }

// Field errors from the server ({ email: ['…'] }) for the form, plus any other message.
function formErrors(error) {
  if (error.code !== 'invalid') return { form: problem(error) }
  const out = {}
  for (const [key, value] of Object.entries(error.body)) out[fieldNames[key] ?? 'form'] = [value].flat().join(' ')
  return out
}

function StaffDialog({ member, onClose }) {
  const [form, setForm] = useState(() => ({ name: member?.name ?? '', email: '', phone: '', password: '', isSuperuser: member?.isSuperuser ?? false }))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setErrors({})
    const fields = member
      ? { name: form.name, isSuperuser: form.isSuperuser, ...(form.password && { password: form.password }) }
      : form
    try {
      await saveStaff(member, fields)
      onClose()
    } catch (error) {
      setErrors(formErrors(error))
      setSaving(false)
    }
  }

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
          <Button type="submit" form="staff-form" disabled={saving}>
            {saving ? 'Saving…' : member ? 'Save Changes' : 'Add Staff Member'}
          </Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full Name" required error={errors.name} className="sm:col-span-2">
          {({ id, invalid }) => <Input id={id} invalid={invalid} value={form.name} onChange={set('name')} autoComplete="off" />}
        </Field>
        {!member && (
          <>
            <Field label="Work Email" required error={errors.email} hint="Used to sign in.">
              {({ id, invalid }) => <Input id={id} type="email" invalid={invalid} value={form.email} onChange={set('email')} autoComplete="off" />}
            </Field>
            <Field label="Mobile Number" required error={errors.phone}>
              {({ id, invalid }) => <Input id={id} type="tel" inputMode="numeric" invalid={invalid} value={form.phone} onChange={set('phone')} autoComplete="off" />}
            </Field>
          </>
        )}
        <Field
          label={member ? 'New Password' : 'Password'}
          required={!member}
          error={errors.password}
          hint={member ? 'Leave empty to keep the current password. Changing it signs them out.' : 'At least 8 characters; share it with them privately.'}
          className="sm:col-span-2"
        >
          {({ id, invalid }) => <Input id={id} type="password" invalid={invalid} value={form.password} onChange={set('password')} autoComplete="new-password" />}
        </Field>
        <div className="sm:col-span-2">
          <Toggle
            checked={form.isSuperuser}
            onChange={(isSuperuser) => setForm({ ...form, isSuperuser })}
            label="Super Admin"
            description="Can block users, change contact credits and manage staff. Staff can view everything and moderate listings."
          />
        </div>
        {errors.form && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">
            {errors.form}
          </p>
        )}
      </form>
    </Modal>
  )
}

export default function StaffPage() {
  const admin = useAdmin()
  const result = useServer('/admin/staff/')
  const staff = result.data ?? []
  const [dialog, setDialog] = useState(null) // { member } (null member = new)
  const canManage = admin.isSuperuser

  const columns = [
    {
      key: 'name', label: 'Name', sort: (s) => s.name,
      render: (s) => (
        <span className="flex items-center gap-2.5">
          <Avatar name={s.name} size="size-8 text-[11px]" />
          <span className="font-semibold text-gray-900">
            {s.name}
            {s.id === admin.id && <span className="ml-1.5 text-xs font-normal text-gray-500">(you)</span>}
          </span>
        </span>
      ),
    },
    { key: 'email', label: 'Email', render: (s) => s.email, sort: (s) => s.email },
    { key: 'phone', label: 'Mobile', render: (s) => s.phone },
    { key: 'role', label: 'Role', render: (s) => (s.isSuperuser ? <Pill tone="violet">Super Admin</Pill> : <Pill>Staff</Pill>), sort: (s) => (s.isSuperuser ? 0 : 1) },
    { key: 'status', label: 'Status', render: (s) => <StatusBadge status={s.isActive ? 'active' : 'inactive'} />, sort: (s) => s.isActive },
    { key: 'lastLogin', label: 'Last Login', render: (s) => dateTime(s.lastLogin), sort: (s) => s.lastLogin ?? '' },
    canManage && {
      key: 'actions', label: 'Actions',
      render: (s) =>
        s.id === admin.id ? (
          <span className="text-xs text-gray-400">—</span>
        ) : (
          <Menu
            label={`Actions for ${s.name}`}
            trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
            items={[
              { label: 'Edit', icon: Pencil, onClick: () => setDialog({ member: s }) },
              { label: s.isActive ? 'Deactivate' : 'Activate', icon: Power, danger: s.isActive, onClick: () => setStaffActive(s, !s.isActive) },
            ]}
          />
        ),
    },
  ].filter(Boolean)

  return (
    <div>
      <PageHeader
        title="Staff / Admin Users"
        subtitle="People who can sign in to this admin panel."
        crumbs={[['Dashboard', '/admin'], ['Staff']]}
        actions={
          canManage && (
            <Button icon={UserPlus} onClick={() => setDialog({ member: null })}>
              Add Staff Member
            </Button>
          )
        }
      />
      {!canManage && <Notice tone="blue">Only a Super Admin can add or change staff accounts.</Notice>}
      <StatGrid className="sm:grid-cols-3">
        <StatCard label="Staff Accounts" value={fmt(staff.length)} icon={Users} />
        <StatCard label="Super Admins" value={fmt(staff.filter((s) => s.isSuperuser).length)} icon={ShieldCheck} tone="violet" />
        <StatCard label="Deactivated" value={fmt(staff.filter((s) => !s.isActive).length)} icon={Power} tone="red" />
      </StatGrid>
      <Card bodyClass="">
        <DataTable noun="staff" caption="Staff accounts" rows={staff} columns={columns} empty={tableEmpty(result, 'staff')} />
      </Card>
      {dialog && <StaffDialog key={dialog.member?.id ?? 'new'} member={dialog.member} onClose={() => setDialog(null)} />}
    </div>
  )
}
