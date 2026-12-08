import { useState } from 'react'
import { Check } from 'lucide-react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { insertRecord, nextId, updateRecord, useDb } from '../../lib/db.js'
import { toast } from '../../lib/toast.js'
import { cropById, crops, districtNames, districts, grades, units } from '../../lib/reference.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { Checkbox, Field, FormSection, Input, Select, Textarea } from '../../ui/Form.jsx'

const steps = ['Requirement Details', 'Buyer & Location', 'Additional Info']

// Add or edit a buyer requirement in three steps (BR03).
export default function RequirementForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const db = useDb()
  const navigate = useNavigate()
  const existing = id ? db.requirements.find((q) => q.id === id) : null
  const buyers = db.users.filter((u) => u.role === 'buyer' && u.status !== 'blocked')
  const preset = buyers.find((b) => b.id === params.get('buyer'))
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState({})
  const [form, setForm] = useState(() =>
    existing
      ? { ...existing, quantity: String(existing.quantity), price: String(existing.price), taluka: existing.taluka ?? '' }
      : {
          buyerId: preset?.id ?? '', crop: '', variety: '', quantity: '', unit: 'Ton', price: '', requiredBy: '', grade: 'A Grade', purchaseType: 'One Time',
          district: preset?.district ?? '', taluka: preset?.taluka ?? '', description: '', priority: false, notifyFarmers: true, status: 'open',
        },
  )
  if (id && !existing) return <Navigate to="/admin/requirements" replace />

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const crop = cropById[form.crop]
  const buyer = db.users.find((u) => u.id === form.buyerId)
  const matching = crop ? db.users.filter((u) => u.role === 'farmer' && u.status === 'active' && (u.primaryCrop === crop.id || u.otherCrops.includes(crop.id))).length : 0

  function check(index) {
    const e = {}
    if (index === 0) {
      if (!form.crop) e.crop = 'Select the crop.'
      if (!(Number(form.quantity) > 0)) e.quantity = 'Enter a quantity above 0.'
      if (!(Number(form.price) > 0)) e.price = 'Enter the expected price.'
      if (!form.requiredBy) e.requiredBy = 'Choose the date it is needed by.'
    }
    if (index === 1) {
      if (!form.buyerId) e.buyerId = 'Select the buyer.'
      if (!form.district) e.district = 'Choose the delivery district.'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function next() {
    if (check(step)) setStep(step + 1)
  }

  function save(event) {
    event.preventDefault()
    for (let i = 0; i < 2; i++) {
      if (!check(i)) {
        setStep(i)
        return toast('Please fix the highlighted fields', 'error')
      }
    }
    const record = {
      buyerId: form.buyerId, crop: form.crop, variety: form.variety || crop.varieties[0], category: crop.category, quantity: Number(form.quantity), unit: form.unit,
      price: Number(form.price), requiredBy: form.requiredBy, grade: form.grade, purchaseType: form.purchaseType, district: form.district, taluka: form.taluka,
      description: form.description.trim(), priority: form.priority, notifyFarmers: form.notifyFarmers, status: form.status,
    }
    if (existing) {
      updateRecord('requirements', existing.id, record)
      toast('Requirement updated')
      return navigate(`/admin/requirements/${existing.id}`)
    }
    const q = insertRecord('requirements', { id: nextId('requirements', 'BR'), ...record, createdAt: new Date().toISOString(), responses: [] })
    toast(form.notifyFarmers ? `Requirement ${q.id} saved · ${matching} matching farmers notified` : `Requirement ${q.id} saved`)
    navigate(`/admin/requirements/${q.id}`)
  }

  return (
    <form onSubmit={save} noValidate>
      <PageHeader
        title={existing ? `Edit Requirement ${existing.id}` : 'Add Buyer Requirement'}
        subtitle="Create a new crop requirement on behalf of a buyer."
        crumbs={[['Dashboard', '/admin'], ['Buyer Requirements', '/admin/requirements'], [existing ? existing.id : 'Add']]}
      />
      <Card bodyClass="p-5">
        <ol className="mb-6 grid gap-2 sm:grid-cols-3">
          {steps.map((label, i) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => (i <= step || check(step)) && setStep(i)}
                aria-current={i === step ? 'step' : undefined}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${i === step ? 'border-green-700 bg-green-700 text-white' : i < step ? 'border-green-200 bg-green-50 text-green-800' : 'border-gray-200 bg-white text-gray-600'}`}
              >
                <span className={`grid size-6 place-items-center rounded-full text-xs ${i === step ? 'bg-white text-green-800' : i < step ? 'bg-green-700 text-white' : 'bg-gray-100'}`}>
                  {i < step ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}
                </span>
                {label}
              </button>
            </li>
          ))}
        </ol>

        {step === 0 && (
          <FormSection title="Requirement Details" columns="sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Crop" required error={errors.crop}>
              {({ id, invalid }) => (
                <Select id={id} invalid={invalid} placeholder="Select crop" options={crops.map((c) => [c.id, c.name])} value={form.crop} onChange={(e) => setForm((f) => ({ ...f, crop: e.target.value, variety: '', unit: cropById[e.target.value]?.unit ?? f.unit }))} />
              )}
            </Field>
            <Field label="Variety">{({ id }) => <Select id={id} placeholder="Any variety" options={crop?.varieties ?? []} value={form.variety} onChange={set('variety')} disabled={!crop} />}</Field>
            <Field label="Quality / Grade">{({ id }) => <Select id={id} options={grades} value={form.grade} onChange={set('grade')} />}</Field>
            <Field label="Quantity" required error={errors.quantity}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="number" min="0" value={form.quantity} onChange={set('quantity')} placeholder="e.g. 20" />}
            </Field>
            <Field label="Unit">{({ id }) => <Select id={id} options={units} value={form.unit} onChange={set('unit')} />}</Field>
            <Field label={`Expected Price (₹ / ${form.unit})`} required error={errors.price}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="number" min="0" value={form.price} onChange={set('price')} placeholder="e.g. 18000" />}
            </Field>
            <Field label="Required By" required error={errors.requiredBy}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="date" value={form.requiredBy} onChange={set('requiredBy')} />}
            </Field>
            <Field label="Purchase Type">{({ id }) => <Select id={id} options={['One Time', 'Recurring']} value={form.purchaseType} onChange={set('purchaseType')} />}</Field>
          </FormSection>
        )}

        {step === 1 && (
          <FormSection title="Buyer & Location" columns="sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Select Buyer" required error={errors.buyerId} className="sm:col-span-2 lg:col-span-1">
              {({ id, invalid }) => (
                <Select
                  id={id}
                  invalid={invalid}
                  placeholder="Choose buyer"
                  options={buyers.map((b) => [b.id, `${b.company} – ${b.name} (${b.id})`])}
                  value={form.buyerId}
                  onChange={(e) => {
                    const b = db.users.find((u) => u.id === e.target.value)
                    setForm((f) => ({ ...f, buyerId: e.target.value, district: f.district || b?.district || '', taluka: f.taluka || b?.taluka || '' }))
                  }}
                  disabled={Boolean(existing)}
                />
              )}
            </Field>
            <Field label="Delivery District" required error={errors.district}>
              {({ id, invalid }) => <Select id={id} invalid={invalid} placeholder="Select district" options={districtNames} value={form.district} onChange={(e) => setForm((f) => ({ ...f, district: e.target.value, taluka: '' }))} />}
            </Field>
            <Field label="Taluka">
              {({ id }) => <Select id={id} placeholder="Select taluka" options={form.district ? Object.keys(districts[form.district]) : []} value={form.taluka} onChange={set('taluka')} disabled={!form.district} />}
            </Field>
            {buyer && (
              <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900 sm:col-span-2 lg:col-span-3">
                {buyer.company} · {buyer.businessType} · {buyer.district} · +91 {buyer.phone}
              </p>
            )}
          </FormSection>
        )}

        {step === 2 && (
          <FormSection title="Additional Info" columns="sm:grid-cols-2">
            <Field label="Description" className="sm:col-span-2">
              {({ id }) => <Textarea id={id} rows={4} value={form.description} onChange={set('description')} placeholder="Packing, delivery, payment terms…" />}
            </Field>
            {existing && <Field label="Status">{({ id }) => <Select id={id} options={[['open', 'Open'], ['matched', 'Matched'], ['in_progress', 'In Progress'], ['closed', 'Closed']]} value={form.status} onChange={set('status')} />}</Field>}
            <div className="flex flex-col gap-3 sm:col-span-2">
              <Checkbox label="Mark as high priority" checked={form.priority} onChange={set('priority')} />
              <Checkbox label={`Notify matching farmers${crop ? ` (${matching} grow ${crop.name.toLowerCase()})` : ''}`} checked={form.notifyFarmers} onChange={set('notifyFarmers')} />
            </div>
          </FormSection>
        )}

        <div className="mt-8 flex flex-wrap justify-between gap-2 border-t border-gray-100 pt-4">
          <Button variant="secondary" onClick={() => (step ? setStep(step - 1) : navigate(existing ? `/admin/requirements/${existing.id}` : '/admin/requirements'))}>
            {step ? 'Back' : 'Cancel'}
          </Button>
          {/* Separate keys so the Next button never turns into the submit button mid-click. */}
          {step < steps.length - 1 ? (
            <Button key="next" onClick={next}>
              Next
            </Button>
          ) : (
            <Button key="save" type="submit">
              Save Requirement
            </Button>
          )}
        </div>
      </Card>
    </form>
  )
}
