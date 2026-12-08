import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { connectionExists, createConnection } from '../../lib/connectionActions.js'
import { useDb } from '../../lib/db.js'
import { toast } from '../../lib/toast.js'
import { cropById, crops, units } from '../../lib/reference.js'
import { Avatar, Button, Card, PageHeader } from '../../ui/basics.jsx'
import { Field, FormSection, Input, Select, Textarea } from '../../ui/Form.jsx'

function PartyCard({ user, empty }) {
  if (!user) return <div className="grid h-20 place-items-center rounded-xl border-2 border-dashed border-gray-200 text-sm text-gray-500">{empty}</div>
  return (
    <div className="flex items-center gap-3 rounded-xl border border-gray-200 p-3">
      <Avatar name={user.name} photo={user.photo} size="size-12 text-sm" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-gray-900">
          {user.company ?? user.name} <span className="font-mono text-xs text-gray-500">({user.id})</span>
        </p>
        <p className="text-gray-500">
          {user.company ? `${user.name} · ` : ''}
          {user.district}, Maharashtra
        </p>
      </div>
    </div>
  )
}

// Manually connect a farmer and a buyer, e.g. for an offline lead (CN03).
export default function ConnectionForm() {
  const db = useDb()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const listing = db.listings.find((l) => l.id === params.get('listing'))
  const farmers = db.users.filter((u) => u.role === 'farmer' && u.status === 'active')
  const buyers = db.users.filter((u) => u.role === 'buyer' && u.status === 'active')
  const [form, setForm] = useState({
    farmerId: listing?.farmerId ?? '', buyerId: '', crop: listing?.crop ?? '', quantity: listing ? String(listing.quantity) : '', unit: listing?.unit ?? 'Ton',
    price: listing ? String(listing.price) : '', type: 'direct', remarks: '',
  })
  const [errors, setErrors] = useState({})
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const farmer = db.users.find((u) => u.id === form.farmerId)
  const buyer = db.users.find((u) => u.id === form.buyerId)

  function save(event) {
    event.preventDefault()
    const e = {}
    if (!form.farmerId) e.farmerId = 'Select the farmer.'
    if (!form.buyerId) e.buyerId = 'Select the buyer.'
    if (!form.crop) e.crop = 'Select the crop.'
    if (!(Number(form.quantity) > 0)) e.quantity = 'Enter a quantity above 0.'
    if (form.farmerId && form.buyerId && connectionExists(form.farmerId, form.buyerId) && !e.buyerId) e.buyerId = 'These two are already connected.'
    setErrors(e)
    if (Object.keys(e).length) return toast('Please fix the highlighted fields', 'error')
    const c = createConnection({
      farmerId: form.farmerId, buyerId: form.buyerId, crop: form.crop, quantity: Number(form.quantity), unit: form.unit, price: Number(form.price) || cropById[form.crop].price[0],
      type: form.type, remarks: form.remarks.trim(), listingId: listing?.id ?? '',
    })
    navigate(`/admin/connections/${c.id}`)
  }

  return (
    <form onSubmit={save} noValidate>
      <PageHeader
        title="Create Connection"
        subtitle="Manually connect a farmer and a buyer (e.g. an offline lead or special request)."
        crumbs={[['Dashboard', '/admin'], ['Connections', '/admin/connections'], ['Create']]}
      />
      <Card bodyClass="space-y-6 p-5">
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_auto_1fr]">
          <div className="space-y-3">
            <Field label="Select Farmer (Seller)" required error={errors.farmerId}>
              {({ id, invalid }) => (
                <Select
                  id={id}
                  invalid={invalid}
                  placeholder="Choose farmer"
                  options={farmers.map((f) => [f.id, `${f.name} (${f.id}) – ${f.district}`])}
                  value={form.farmerId}
                  onChange={(e) => {
                    const f = db.users.find((u) => u.id === e.target.value)
                    setForm((x) => ({ ...x, farmerId: e.target.value, crop: x.crop || f?.primaryCrop || '', unit: cropById[x.crop || f?.primaryCrop]?.unit ?? x.unit }))
                  }}
                />
              )}
            </Field>
            <PartyCard user={farmer} empty="No farmer selected" />
          </div>
          <ArrowLeftRight className="mx-auto mt-9 hidden size-6 text-green-700 lg:block" aria-hidden="true" />
          <div className="space-y-3">
            <Field label="Select Buyer" required error={errors.buyerId}>
              {({ id, invalid }) => <Select id={id} invalid={invalid} placeholder="Choose buyer" options={buyers.map((b) => [b.id, `${b.company} – ${b.name} (${b.id})`])} value={form.buyerId} onChange={set('buyerId')} />}
            </Field>
            <PartyCard user={buyer} empty="No buyer selected" />
          </div>
        </div>
        <FormSection title="Deal Details" columns="sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Crop" required error={errors.crop}>
            {({ id, invalid }) => <Select id={id} invalid={invalid} placeholder="Select crop" options={crops.map((c) => [c.id, c.name])} value={form.crop} onChange={(e) => setForm((f) => ({ ...f, crop: e.target.value, unit: cropById[e.target.value]?.unit ?? f.unit }))} />}
          </Field>
          <Field label="Quantity" required error={errors.quantity}>
            {({ id, invalid }) => <Input id={id} invalid={invalid} type="number" min="0" value={form.quantity} onChange={set('quantity')} placeholder="e.g. 20" />}
          </Field>
          <Field label="Unit">{({ id }) => <Select id={id} options={units} value={form.unit} onChange={set('unit')} />}</Field>
          <Field label={`Expected Price (₹/${form.unit})`}>{({ id }) => <Input id={id} type="number" min="0" value={form.price} onChange={set('price')} placeholder="e.g. 18000" />}</Field>
          <Field label="Connection Type">{({ id }) => <Select id={id} options={[['direct', 'Direct'], ['referral', 'Referral'], ['requirement', 'Requirement']]} value={form.type} onChange={set('type')} />}</Field>
          <Field label="Remarks / Note" className="sm:col-span-2 lg:col-span-3">
            {({ id }) => <Textarea id={id} rows={2} value={form.remarks} onChange={set('remarks')} placeholder="e.g. Farmer ready to supply from 25 Sep." />}
          </Field>
        </FormSection>
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <Button variant="secondary" onClick={() => navigate('/admin/connections')}>
            Cancel
          </Button>
          <Button type="submit">Create Connection</Button>
        </div>
      </Card>
    </form>
  )
}
