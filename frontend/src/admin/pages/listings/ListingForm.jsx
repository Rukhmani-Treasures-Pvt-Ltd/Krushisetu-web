import { useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { compressImage } from '../../../lib/images.js'
import { insertRecord, nextId, updateRecord, useDb } from '../../lib/db.js'
import { listingPhotos } from '../../lib/listingActions.js'
import { toast } from '../../lib/toast.js'
import { cropById, crops, districtNames, districts, grades, units } from '../../lib/reference.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { Checkbox, Field, FormSection, Input, Select, Textarea } from '../../ui/Form.jsx'
import { Tabs } from '../../ui/Tabs.jsx'

const sections = [
  { id: 'crop', label: 'Crop Details' },
  { id: 'price', label: 'Price & Quantity' },
  { id: 'location', label: 'Location' },
  { id: 'media', label: 'Media & Notes' },
]
const today = () => new Date().toISOString().slice(0, 10)

// Add a crop listing on behalf of a farmer, or edit one (C03).
export default function ListingForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const db = useDb()
  const navigate = useNavigate()
  const existing = id ? db.listings.find((l) => l.id === id) : null
  const farmers = db.users.filter((u) => u.role === 'farmer' && u.status !== 'blocked')
  const preset = farmers.find((f) => f.id === params.get('farmer'))
  const [section, setSection] = useState('crop')
  const [errors, setErrors] = useState({})
  const [form, setForm] = useState(() =>
    existing
      ? { ...existing, quantity: String(existing.quantity), price: String(existing.price), photoUrls: listingPhotos(existing) }
      : {
          farmerId: preset?.id ?? '', crop: preset?.primaryCrop ?? '', variety: '', grade: 'A Grade', quantity: '', unit: cropById[preset?.primaryCrop]?.unit ?? 'Ton', price: '',
          negotiable: true, availableFrom: today(), availableTill: '', district: preset?.district ?? '', taluka: preset?.taluka ?? '', photoUrls: [], description: '',
          status: 'active', verified: true,
        },
  )
  if (id && !existing) return <Navigate to="/admin/listings" replace />

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const crop = cropById[form.crop]
  const farmer = db.users.find((u) => u.id === form.farmerId)

  function chooseFarmer(e) {
    const f = db.users.find((u) => u.id === e.target.value)
    setForm((x) => ({ ...x, farmerId: e.target.value, district: f?.district ?? x.district, taluka: f?.taluka ?? '', crop: x.crop || f?.primaryCrop || '' }))
  }

  async function addPhotos(e) {
    const files = [...e.target.files].slice(0, 5 - form.photoUrls.length)
    e.target.value = ''
    const urls = await Promise.all(files.map((file) => compressImage(file, 800, 0.72)))
    setForm((f) => ({ ...f, photoUrls: [...f.photoUrls, ...urls].slice(0, 5) }))
  }

  function validate() {
    const e = {}
    if (!form.farmerId) e.farmerId = ['crop', 'Select the farmer.']
    if (!form.crop) e.crop = ['crop', 'Select the crop.']
    if (!(Number(form.quantity) > 0)) e.quantity = ['price', 'Enter a quantity above 0.']
    if (!(Number(form.price) > 0)) e.price = ['price', 'Enter the expected price.']
    if (!form.availableFrom) e.availableFrom = ['price', 'Choose when the crop is available.']
    if (form.availableTill && form.availableTill < form.availableFrom) e.availableTill = ['price', 'Must be after “Available From”.']
    if (!form.district) e.district = ['location', 'Choose a district.']
    setErrors(e)
    const first = Object.values(e)[0]
    if (first) setSection(first[0])
    return !first
  }

  function save(event) {
    event.preventDefault()
    if (!validate()) return toast('Please fix the highlighted fields', 'error')
    const record = {
      farmerId: form.farmerId, crop: form.crop, variety: form.variety || crop.varieties[0], category: crop.category, grade: form.grade,
      quantity: Number(form.quantity), unit: form.unit, price: Number(form.price), negotiable: form.negotiable,
      availableFrom: form.availableFrom, availableTill: form.availableTill || form.availableFrom, district: form.district, taluka: form.taluka,
      photoUrls: form.photoUrls.filter((u) => u.startsWith('data:')), photos: form.photoUrls.length, description: form.description.trim(),
      status: form.status, verified: form.verified,
    }
    if (existing) {
      updateRecord('listings', existing.id, record)
      toast('Listing updated')
      return navigate(`/admin/listings/${existing.id}`)
    }
    const listing = insertRecord('listings', { id: nextId('listings', 'CL'), ...record, createdAt: new Date().toISOString(), views: 0, inquiries: 0, rejectReason: '', addedByAdmin: true })
    toast(`Listing ${listing.id} created`)
    navigate(`/admin/listings/${listing.id}`)
  }

  const err = (key) => errors[key]?.[1]
  const badge = (sectionId) => Object.values(errors).some(([s]) => s === sectionId)

  return (
    <form onSubmit={save} noValidate>
      <PageHeader
        title={existing ? `Edit Listing ${existing.id}` : 'Add Crop Listing'}
        subtitle={existing ? 'Update crop, price, location or photos.' : 'Create a new crop listing on behalf of a farmer.'}
        crumbs={[['Dashboard', '/admin'], ['Crop Listings', '/admin/listings'], [existing ? existing.id : 'Add']]}
      />
      <Card bodyClass="p-5">
        <Tabs
          variant="pill"
          className="mb-6"
          label="Form sections"
          value={section}
          onChange={setSection}
          tabs={sections.map((s) => ({ ...s, label: badge(s.id) ? `${s.label} •` : s.label }))}
        />

        <div hidden={section !== 'crop'}>
          <FormSection title="Crop Details" columns="sm:grid-cols-2">
            <Field label="Select Farmer" required error={err('farmerId')}>
              {({ id, invalid }) => (
                <Select
                  id={id}
                  invalid={invalid}
                  placeholder="Choose farmer"
                  options={farmers.map((f) => [f.id, `${f.name} (${f.id}) – ${f.district}`])}
                  value={form.farmerId}
                  onChange={chooseFarmer}
                  disabled={Boolean(existing)}
                />
              )}
            </Field>
            <Field label="Crop" required error={err('crop')}>
              {({ id, invalid }) => (
                <Select
                  id={id}
                  invalid={invalid}
                  placeholder="Choose crop"
                  options={crops.map((c) => [c.id, c.name])}
                  value={form.crop}
                  onChange={(e) => setForm((f) => ({ ...f, crop: e.target.value, variety: '', unit: cropById[e.target.value]?.unit ?? f.unit }))}
                />
              )}
            </Field>
            <Field label="Variety">{({ id }) => <Select id={id} placeholder="Choose variety" options={crop?.varieties ?? []} value={form.variety} onChange={set('variety')} disabled={!crop} />}</Field>
            <Field label="Quality / Grade">{({ id }) => <Select id={id} options={grades} value={form.grade} onChange={set('grade')} />}</Field>
          </FormSection>
          {farmer && (
            <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
              {farmer.name} · {farmer.village}, {farmer.district} · +91 {farmer.phone} · {farmer.landAcres} acres
            </p>
          )}
        </div>

        <div hidden={section !== 'price'}>
          <FormSection title="Price & Quantity" columns="sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Quantity" required error={err('quantity')}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="number" min="0" value={form.quantity} onChange={set('quantity')} placeholder="e.g. 10" />}
            </Field>
            <Field label="Unit">{({ id }) => <Select id={id} options={units} value={form.unit} onChange={set('unit')} />}</Field>
            <Field label={`Expected Price (₹ / ${form.unit})`} required error={err('price')} hint={crop ? `Usual: ₹${crop.price[0].toLocaleString('en-IN')} – ₹${crop.price[1].toLocaleString('en-IN')} / ${crop.unit}` : undefined}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="number" min="0" value={form.price} onChange={set('price')} placeholder="e.g. 18000" />}
            </Field>
            <div className="flex items-end pb-2.5">
              <Checkbox label="Price negotiable" checked={form.negotiable} onChange={set('negotiable')} />
            </div>
            <Field label="Availability From" required error={err('availableFrom')}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="date" value={form.availableFrom} onChange={set('availableFrom')} />}
            </Field>
            <Field label="Availability Till" error={err('availableTill')}>
              {({ id, invalid }) => <Input id={id} invalid={invalid} type="date" min={form.availableFrom} value={form.availableTill} onChange={set('availableTill')} />}
            </Field>
          </FormSection>
          {Number(form.quantity) > 0 && Number(form.price) > 0 && (
            <p className="mt-4 text-sm text-gray-600">
              Estimated value: <strong className="text-gray-900">₹{(Number(form.quantity) * Number(form.price)).toLocaleString('en-IN')}</strong>
            </p>
          )}
        </div>

        <div hidden={section !== 'location'}>
          <FormSection title="Pickup Location" columns="sm:grid-cols-2 lg:grid-cols-3">
            <Field label="State">{({ id }) => <Select id={id} options={['Maharashtra']} value="Maharashtra" disabled />}</Field>
            <Field label="District" required error={err('district')}>
              {({ id, invalid }) => <Select id={id} invalid={invalid} placeholder="Select district" options={districtNames} value={form.district} onChange={(e) => setForm((f) => ({ ...f, district: e.target.value, taluka: '' }))} />}
            </Field>
            <Field label="Taluka">
              {({ id }) => <Select id={id} placeholder="Select taluka" options={form.district ? Object.keys(districts[form.district]) : []} value={form.taluka} onChange={set('taluka')} disabled={!form.district} />}
            </Field>
          </FormSection>
        </div>

        <div hidden={section !== 'media'}>
          <p className="mb-3 text-sm font-bold text-gray-900">Crop Photos (max 5)</p>
          <ul className="flex flex-wrap gap-3">
            {form.photoUrls.map((url, i) => (
              <li key={i} className="relative">
                <img src={url} alt={`Photo ${i + 1}`} className="size-24 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, photoUrls: f.photoUrls.filter((_, j) => j !== i) }))}
                  aria-label={`Remove photo ${i + 1}`}
                  className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-gray-900 text-white"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
            {form.photoUrls.length < 5 && (
              <li>
                <label className="grid size-24 cursor-pointer place-content-center justify-items-center gap-1 rounded-lg border-2 border-dashed border-gray-300 text-xs font-semibold text-gray-600 hover:border-green-600 hover:text-green-700 focus-within:outline-2 focus-within:outline-green-700">
                  <ImagePlus className="size-5" aria-hidden="true" />
                  Upload
                  <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} />
                </label>
              </li>
            )}
          </ul>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Field label="Description" className="sm:col-span-2">
              {({ id }) => <Textarea id={id} rows={4} value={form.description} onChange={set('description')} placeholder="Size, packing, storage, pickup details…" />}
            </Field>
            <Field label="Listing Status">{({ id }) => <Select id={id} options={[['active', 'Active (visible to buyers)'], ['pending', 'Pending review'], ['inactive', 'Inactive']]} value={form.status} onChange={set('status')} />}</Field>
            <div className="flex items-end pb-2.5">
              <Checkbox label="Mark as verified listing" checked={form.verified} onChange={set('verified')} />
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap justify-between gap-2 border-t border-gray-100 pt-4">
          <div className="flex gap-2">
            {section !== sections[0].id && (
              <Button variant="secondary" onClick={() => setSection(sections[sections.findIndex((s) => s.id === section) - 1].id)}>
                Back
              </Button>
            )}
            {section !== sections.at(-1).id && (
              <Button variant="outline" onClick={() => setSection(sections[sections.findIndex((s) => s.id === section) + 1].id)}>
                Next
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate(existing ? `/admin/listings/${existing.id}` : '/admin/listings')}>
              Cancel
            </Button>
            <Button type="submit">Save Listing</Button>
          </div>
        </div>
      </Card>
    </form>
  )
}
