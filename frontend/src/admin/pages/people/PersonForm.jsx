import { useState } from 'react'
import { Camera, ShieldCheck, Store, Tractor, Trash2 } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { compressImage } from '../../../lib/images.js'
import { insertRecord, nextId, updateRecord, useDb } from '../../lib/db.js'
import { personLink } from '../../lib/derive.js'
import { toast } from '../../lib/toast.js'
import {
  businessTypes, companyTypes, crops, districtNames, districts, irrigationTypes, languages, purchaseVolumes, STATE,
} from '../../lib/reference.js'
import { Avatar, Button, Card, PageHeader } from '../../ui/basics.jsx'
import { Checkbox, Field, FormSection, Input, Select, Textarea } from '../../ui/Form.jsx'

const roleTabs = [
  ['farmer', 'Farmer', Tractor],
  ['buyer', 'Buyer', Store],
  ['admin', 'Admin User', ShieldCheck],
]

function blank(role) {
  return {
    role, name: '', phone: '', email: '', gender: '', dob: '', state: STATE, district: '', taluka: '', village: '', photo: '',
    status: 'active', verified: false, language: role === 'farmer' ? 'Marathi' : 'English', planId: 'free', note: '',
    primaryCrop: '', otherCrops: [], landAcres: '', irrigation: '', experience: '',
    company: '', businessType: '', companyType: '', gst: '', purchaseVolume: '', purchaseCategories: [], altPhone: '',
  }
}

// Add or edit a farmer/buyer. `role` is fixed on the Farmers/Buyers screens and
// chosen with tabs on "Add User".
export default function PersonForm({ role: fixedRole }) {
  const { id } = useParams()
  const db = useDb()
  const navigate = useNavigate()
  const existing = id ? db.users.find((u) => u.id === id) : null
  const [role, setRole] = useState(existing?.role ?? fixedRole ?? 'farmer')
  const [form, setForm] = useState(() => (existing ? { ...blank(existing.role), ...existing, note: '' } : blank(fixedRole ?? 'farmer')))
  const [errors, setErrors] = useState({})
  if (id && !existing) return <Navigate to="/admin/users" replace />
  if (role === 'admin') return <Navigate to="/admin/staff?add=1" replace />

  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event?.target ? (event.target.type === 'checkbox' ? event.target.checked : event.target.value) : event }))
  const listPath = fixedRole ? `/admin/${fixedRole}s` : '/admin/users'
  const talukas = form.district ? Object.keys(districts[form.district]) : []
  const villages = form.district && form.taluka ? (districts[form.district][form.taluka] ?? []) : []
  const plans = db.plans.filter((p) => p.status === 'active' && (p.userType === 'both' || p.userType === role))

  function validate() {
    const e = {}
    if (!form.name.trim()) e.name = 'Enter the full name.'
    if (!/^[6-9]\d{9}$/.test(form.phone)) e.phone = 'Enter a 10-digit mobile number.'
    else if (db.users.some((u) => u.phone === form.phone && u.id !== existing?.id)) e.phone = 'This number is already registered.'
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email.'
    if (!form.district) e.district = 'Choose a district.'
    if (role === 'farmer' && !form.primaryCrop) e.primaryCrop = 'Choose the main crop.'
    if (role === 'buyer' && !form.company.trim()) e.company = 'Enter the company name.'
    if (role === 'buyer' && !form.businessType) e.businessType = 'Choose a business type.'
    if (role === 'buyer' && form.gst && form.gst !== existing?.gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(form.gst)) e.gst = 'GST number looks incorrect (15 characters, e.g. 27ABCDE1234F1Z5).'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save(event) {
    event.preventDefault()
    if (!validate()) {
      toast('Please fix the highlighted fields', 'error')
      return
    }
    const { note, ...fields } = form
    const common = {
      name: fields.name.trim(), phone: fields.phone, email: fields.email.trim(), gender: fields.gender, dob: fields.dob, state: STATE,
      district: fields.district, taluka: fields.taluka, village: fields.village, photo: fields.photo, status: fields.status,
      verified: fields.verified, language: fields.language, planId: fields.planId,
    }
    const extra =
      role === 'farmer'
        ? { primaryCrop: fields.primaryCrop, otherCrops: fields.otherCrops.filter((c) => c !== fields.primaryCrop), landAcres: Number(fields.landAcres) || 0, irrigation: fields.irrigation, experience: Number(fields.experience) || 0 }
        : { company: fields.company.trim(), businessType: fields.businessType, companyType: fields.companyType, gst: fields.gst.toUpperCase(), purchaseVolume: fields.purchaseVolume, purchaseCategories: fields.purchaseCategories, altPhone: fields.altPhone }
    if (existing) {
      updateRecord('users', existing.id, { ...common, ...extra })
      toast('Changes saved')
      navigate(personLink(existing))
      return
    }
    const now = new Date().toISOString()
    const user = insertRecord('users', {
      id: nextId('users', role === 'farmer' ? 'F' : 'B'),
      role, ...common, ...extra, joinedAt: now, lastLogin: now, loginCount: 0, source: 'admin',
      aadhaar: role === 'farmer' ? '' : undefined,
      documents: [],
      notes: note.trim() ? [{ id: `n${Date.now()}`, text: note.trim(), by: 'Admin', at: now }] : [],
    })
    toast(`${user.name} added (${user.id})`)
    navigate(personLink(user))
  }

  async function pickPhoto(event) {
    const file = event.target.files[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) return toast('Photo must be 2 MB or smaller', 'error')
    setForm((f) => ({ ...f, photo: '' }))
    const photo = await compressImage(file, 320, 0.8)
    setForm((f) => ({ ...f, photo }))
  }

  const toggleIn = (key, value) => setForm((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((v) => v !== value) : [...f[key], value] }))
  const title = existing ? `Edit ${existing.name}` : `Add New ${fixedRole === 'buyer' ? 'Buyer' : fixedRole === 'farmer' ? 'Farmer' : 'User'}`
  const crumbBase = fixedRole === 'buyer' ? ['Buyers', '/admin/buyers'] : fixedRole === 'farmer' ? ['Farmers', '/admin/farmers'] : ['Users', '/admin/users']

  return (
    <form onSubmit={save} noValidate>
      <PageHeader
        title={title}
        subtitle={existing ? `${existing.id} · update profile details` : 'Create a new account manually. The user can sign in with this mobile number.'}
        crumbs={[['Dashboard', '/admin'], crumbBase, [existing ? existing.id : 'Add New']]}
      />
      {!existing && !fixedRole && (
        <div className="mb-4 grid max-w-xl grid-cols-3 gap-2" role="radiogroup" aria-label="User type">
          {roleTabs.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={role === value}
              onClick={() => {
                setRole(value)
                if (value !== 'admin') setForm((f) => ({ ...blank(value), name: f.name, phone: f.phone, email: f.email, district: f.district, taluka: f.taluka, village: f.village }))
              }}
              className={`flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-semibold transition ${role === value ? 'border-green-700 bg-green-700 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-green-600'}`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}

      <Card className="space-y-8">
        <div className="space-y-8">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
            <FormSection title={role === 'buyer' ? 'Contact Person' : 'Basic Information'}>
              <Field label="Full Name" required error={errors.name}>
                {({ id, invalid }) => <Input id={id} invalid={invalid} value={form.name} onChange={set('name')} placeholder="Enter full name" autoComplete="off" />}
              </Field>
              <Field label="Mobile Number" required error={errors.phone}>
                {({ id, invalid }) => <Input id={id} invalid={invalid} inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => set('phone')(e.target.value.replace(/\D/g, ''))} placeholder="10-digit mobile number" />}
              </Field>
              <Field label="Email (optional)" error={errors.email}>
                {({ id, invalid }) => <Input id={id} invalid={invalid} type="email" value={form.email} onChange={set('email')} placeholder="Enter email" />}
              </Field>
              <Field label="Gender">{({ id }) => <Select id={id} placeholder="Select" options={['Male', 'Female', 'Other']} value={form.gender} onChange={set('gender')} />}</Field>
              <Field label="Date of Birth">{({ id }) => <Input id={id} type="date" value={form.dob} onChange={set('dob')} max={new Date().toISOString().slice(0, 10)} />}</Field>
              <Field label="Preferred Language">{({ id }) => <Select id={id} options={languages} value={form.language} onChange={set('language')} />}</Field>
            </FormSection>
            <div>
              <p className="mb-3 text-sm font-bold text-gray-900">Profile Photo</p>
              <div className="flex items-center gap-3">
                <Avatar name={form.name || '?'} photo={form.photo} size="size-20 text-xl" />
                <div className="space-y-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-green-700 px-3 text-sm font-semibold text-green-800 hover:bg-green-50 focus-within:outline-2 focus-within:outline-green-700">
                    <Camera className="size-4" aria-hidden="true" />
                    Upload Photo
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pickPhoto} />
                  </label>
                  {form.photo && (
                    <button type="button" onClick={() => setForm((f) => ({ ...f, photo: '' }))} className="flex items-center gap-1 text-xs text-red-600 hover:underline">
                      <Trash2 className="size-3" aria-hidden="true" /> Remove
                    </button>
                  )}
                  <p className="text-xs text-gray-500">JPG, PNG (max 2 MB)</p>
                </div>
              </div>
            </div>
          </div>

          {role === 'buyer' && (
            <FormSection title="Business Information">
              <Field label="Company Name" required error={errors.company}>
                {({ id, invalid }) => <Input id={id} invalid={invalid} value={form.company} onChange={set('company')} placeholder="Enter company name" />}
              </Field>
              <Field label="Business Type" required error={errors.businessType}>
                {({ id, invalid }) => <Select id={id} invalid={invalid} placeholder="Select type" options={businessTypes} value={form.businessType} onChange={set('businessType')} />}
              </Field>
              <Field label="Company Type">{({ id }) => <Select id={id} placeholder="Select" options={companyTypes} value={form.companyType} onChange={set('companyType')} />}</Field>
              <Field label="GST Number (optional)" error={errors.gst}>
                {({ id, invalid }) => <Input id={id} invalid={invalid} value={form.gst} onChange={set('gst')} maxLength={15} placeholder="27ABCDE1234F1Z5" className="uppercase" />}
              </Field>
              <Field label="Annual Purchase Volume">{({ id }) => <Select id={id} placeholder="Select" options={purchaseVolumes} value={form.purchaseVolume} onChange={set('purchaseVolume')} />}</Field>
              <Field label="Alternate Number">
                {({ id }) => <Input id={id} inputMode="numeric" maxLength={10} value={form.altPhone} onChange={(e) => set('altPhone')(e.target.value.replace(/\D/g, ''))} placeholder="Optional" />}
              </Field>
              <div className="sm:col-span-2 lg:col-span-3">
                <p className="mb-1.5 text-xs font-semibold text-gray-700">Purchase Categories</p>
                <div className="flex flex-wrap gap-4">
                  {['Vegetables', 'Fruits', 'Cereals', 'Pulses', 'Oilseeds', 'Spices'].map((c) => (
                    <Checkbox key={c} label={c} checked={form.purchaseCategories.includes(c)} onChange={() => toggleIn('purchaseCategories', c)} />
                  ))}
                </div>
              </div>
            </FormSection>
          )}

          <FormSection title="Location" columns="sm:grid-cols-2 lg:grid-cols-4">
            <Field label="State">{({ id }) => <Select id={id} options={[STATE]} value={STATE} disabled />}</Field>
            <Field label="District" required error={errors.district}>
              {({ id, invalid }) => (
                <Select id={id} invalid={invalid} placeholder="Select district" options={districtNames} value={form.district} onChange={(e) => setForm((f) => ({ ...f, district: e.target.value, taluka: '', village: '' }))} />
              )}
            </Field>
            <Field label="Taluka">
              {({ id }) => <Select id={id} placeholder="Select taluka" options={talukas} value={form.taluka} disabled={!form.district} onChange={(e) => setForm((f) => ({ ...f, taluka: e.target.value, village: '' }))} />}
            </Field>
            <Field label="Village">{({ id }) => <Select id={id} placeholder="Select village" options={villages} value={form.village} disabled={!form.taluka} onChange={set('village')} />}</Field>
          </FormSection>

          {role === 'farmer' && (
            <FormSection title="Farming Details" columns="sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Primary Crop" required error={errors.primaryCrop}>
                {({ id, invalid }) => <Select id={id} invalid={invalid} placeholder="Select crop" options={crops.map((c) => [c.id, c.name])} value={form.primaryCrop} onChange={set('primaryCrop')} />}
              </Field>
              <Field label="Total Land (Acres)">{({ id }) => <Input id={id} type="number" min="0" step="0.5" value={form.landAcres} onChange={set('landAcres')} placeholder="Enter acres" />}</Field>
              <Field label="Irrigation Type">{({ id }) => <Select id={id} placeholder="Select" options={irrigationTypes} value={form.irrigation} onChange={set('irrigation')} />}</Field>
              <Field label="Farming Experience (Years)">{({ id }) => <Input id={id} type="number" min="0" value={form.experience} onChange={set('experience')} placeholder="Enter years" />}</Field>
              <div className="sm:col-span-2 lg:col-span-4">
                <p className="mb-1.5 text-xs font-semibold text-gray-700">Other Crops</p>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {crops
                    .filter((c) => c.id !== form.primaryCrop)
                    .map((c) => (
                      <Checkbox key={c.id} label={c.name} checked={form.otherCrops.includes(c.id)} onChange={() => toggleIn('otherCrops', c.id)} />
                    ))}
                </div>
              </div>
            </FormSection>
          )}

          <FormSection title="Account">
            <Field label="Status">{({ id }) => <Select id={id} options={[['active', 'Active'], ['pending', 'Pending'], ['inactive', 'Inactive']]} value={form.status} onChange={set('status')} />}</Field>
            <Field label="Plan" hint={existing ? 'Change paid plans from Subscriptions.' : undefined}>
              {({ id }) => <Select id={id} options={plans.map((p) => [p.id, p.name])} value={form.planId} onChange={set('planId')} />}
            </Field>
            <div className="flex items-end pb-2">
              <Checkbox label="Documents checked — mark as verified" checked={form.verified} onChange={set('verified')} />
            </div>
            {!existing && (
              <Field label="Internal Note (optional)" className="sm:col-span-2 lg:col-span-3">
                {({ id }) => <Textarea id={id} rows={2} value={form.note} onChange={set('note')} placeholder="Only visible to admins" />}
              </Field>
            )}
          </FormSection>
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <Button variant="secondary" onClick={() => navigate(existing ? personLink(existing) : listPath)}>
            Cancel
          </Button>
          <Button type="submit">{existing ? 'Save Changes' : `Create ${role === 'buyer' ? 'Buyer' : 'Farmer'}`}</Button>
        </div>
      </Card>
    </form>
  )
}
