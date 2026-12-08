import { useState } from 'react'
import { Check, Plus, Save, X } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { updateRecord, useDb } from '../../lib/db.js'
import { inr } from '../../lib/format.js'
import { durationLabel, planAudience, planPerks, savePlan } from '../../lib/planActions.js'
import { Button, Card, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { Field, FormSection, Input, Select, Textarea, Toggle } from '../../ui/Form.jsx'

const blank = {
  name: '', userType: 'both', months: 6, price: '', discount: 0, status: 'active', popular: false, description: '',
  listingLimit: '', contactLimit: '', benefits: [], perks: {}, trialDays: 0, autoRenew: true,
}

// Add or edit a plan (PS02), with a live preview of the plan card.
export default function PlanForm() {
  const { id } = useParams()
  const db = useDb()
  const navigate = useNavigate()
  const existing = id ? db.plans.find((p) => p.id === id) : null
  const [form, setForm] = useState(() => ({ ...blank, ...existing, benefits: [...(existing?.benefits ?? [])], perks: { ...existing?.perks } }))
  const [benefit, setBenefit] = useState('')
  const [errors, setErrors] = useState({})
  if (id && !existing) return <Navigate to="/admin/plans" replace />

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const addBenefit = () => {
    const text = benefit.trim()
    if (!text || form.benefits.includes(text)) return
    setForm({ ...form, benefits: [...form.benefits, text] })
    setBenefit('')
  }
  const finalPrice = Math.round((Number(form.price) || 0) * (1 - (Number(form.discount) || 0) / 100))

  function submit(e) {
    e.preventDefault()
    const next = {}
    if (!form.name.trim()) next.name = 'Enter a plan name'
    else if (db.plans.some((p) => p.name.toLowerCase() === form.name.trim().toLowerCase() && p.id !== id)) next.name = 'A plan with this name already exists'
    if (form.price === '' || Number(form.price) < 0) next.price = 'Enter a price (0 for free)'
    if (Number(form.discount) < 0 || Number(form.discount) > 90) next.discount = 'Discount must be 0–90%'
    if (!form.benefits.length) next.benefits = 'Add at least one benefit'
    setErrors(next)
    if (Object.keys(next).length) return
    const fields = {
      ...form,
      name: form.name.trim(),
      months: Number(form.months),
      price: Number(form.price),
      discount: Number(form.discount) || 0,
      trialDays: Number(form.trialDays) || 0,
      listingLimit: form.listingLimit === '' ? '' : Number(form.listingLimit),
      contactLimit: form.contactLimit === '' ? '' : Number(form.contactLimit),
    }
    // Only one plan can carry the "Most Popular" ribbon.
    if (fields.popular) for (const p of db.plans) if (p.popular && p.id !== id) updateRecord('plans', p.id, { popular: false })
    savePlan(fields, id)
    navigate('/admin/plans')
  }

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader
        title={existing ? `Edit ${existing.name}` : 'Add New Plan'}
        crumbs={[['Dashboard', '/admin'], ['Plans', '/admin/plans'], [existing ? 'Edit Plan' : 'Add Plan']]}
        actions={
          <>
            <LinkButton variant="secondary" to="/admin/plans">
              Cancel
            </LinkButton>
            <Button type="submit" icon={Save}>
              {existing ? 'Save Changes' : 'Create Plan'}
            </Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Plan Details">
            <FormSection columns="sm:grid-cols-2">
              <Field label="Plan Name" required error={errors.name}>
                {({ id: fid, invalid }) => <Input id={fid} invalid={invalid} value={form.name} onChange={set('name')} placeholder="e.g. Standard Plan" />}
              </Field>
              <Field label="User Type" required>
                {({ id: fid }) => <Select id={fid} options={Object.entries(planAudience)} value={form.userType} onChange={set('userType')} />}
              </Field>
              <Field label="Duration" required>
                {({ id: fid }) => <Select id={fid} options={[1, 3, 6, 12].map((m) => [String(m), durationLabel(m)])} value={String(form.months)} onChange={set('months')} />}
              </Field>
              <Field label="Price (₹)" required error={errors.price}>
                {({ id: fid, invalid }) => <Input id={fid} invalid={invalid} type="number" min="0" value={form.price} onChange={set('price')} placeholder="999" />}
              </Field>
              <Field label="Discount (%)" error={errors.discount} hint={form.discount > 0 ? `Users pay ${inr(finalPrice)}` : 'Optional launch or festival offer'}>
                {({ id: fid, invalid }) => <Input id={fid} invalid={invalid} type="number" min="0" max="90" value={form.discount} onChange={set('discount')} />}
              </Field>
              <Field label="Free Trial (days)">
                {({ id: fid }) => <Input id={fid} type="number" min="0" value={form.trialDays} onChange={set('trialDays')} />}
              </Field>
              <Field label="Description" className="sm:col-span-2">
                {({ id: fid }) => <Textarea id={fid} rows={2} value={form.description} onChange={set('description')} placeholder="Shown under the plan name on the pricing page" />}
              </Field>
            </FormSection>
          </Card>

          <Card title="Limits & Features">
            <FormSection columns="sm:grid-cols-2">
              <Field label="Crop listing limit" hint="Leave empty for unlimited">
                {({ id: fid }) => <Input id={fid} type="number" min="0" value={form.listingLimit} onChange={set('listingLimit')} />}
              </Field>
              <Field label="Contact views per month" hint="Leave empty for unlimited">
                {({ id: fid }) => <Input id={fid} type="number" min="0" value={form.contactLimit} onChange={set('contactLimit')} />}
              </Field>
            </FormSection>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {planPerks.map(([key, label]) => (
                <Toggle key={key} label={label} checked={Boolean(form.perks[key])} onChange={(on) => setForm({ ...form, perks: { ...form.perks, [key]: on } })} />
              ))}
            </div>
          </Card>

          <Card title="Benefits" subtitle="Listed on the plan card, in this order">
            <div className="flex gap-2">
              <label htmlFor="benefit" className="sr-only">
                New benefit
              </label>
              <Input
                id="benefit"
                value={benefit}
                onChange={(e) => setBenefit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addBenefit()
                  }
                }}
                placeholder="e.g. Direct buyer connections"
                invalid={Boolean(errors.benefits)}
              />
              <Button variant="outline" icon={Plus} onClick={addBenefit}>
                Add
              </Button>
            </div>
            {errors.benefits && (
              <p className="mt-1 text-sm text-red-600" role="alert">
                {errors.benefits}
              </p>
            )}
            <ul className="mt-3 space-y-2">
              {form.benefits.map((b) => (
                <li key={b} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <Check className="size-4 text-green-700" aria-hidden="true" />
                    {b}
                  </span>
                  <button type="button" aria-label={`Remove ${b}`} className="grid size-7 place-items-center rounded-md text-gray-500 hover:bg-red-50 hover:text-red-600" onClick={() => setForm({ ...form, benefits: form.benefits.filter((x) => x !== b) })}>
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Status">
            <div className="space-y-3">
              <Toggle label="Active" description="Inactive plans are hidden from users" checked={form.status === 'active'} onChange={(on) => setForm({ ...form, status: on ? 'active' : 'inactive' })} />
              <Toggle label="Mark as Most Popular" description="Highlights this plan on the pricing page" checked={form.popular} onChange={(on) => setForm({ ...form, popular: on })} />
              <Toggle label="Allow auto-renew" checked={form.autoRenew !== false} onChange={(on) => setForm({ ...form, autoRenew: on })} />
            </div>
          </Card>
          <Card title="Preview">
            <div className={`rounded-2xl border p-5 ${form.popular ? 'border-green-600 ring-1 ring-green-600' : 'border-gray-200'}`}>
              {form.popular && <Pill tone="green">Most Popular</Pill>}
              <p className="mt-1 text-lg font-bold text-gray-900">{form.name || 'Plan name'}</p>
              <p className="text-sm text-gray-500">For {planAudience[form.userType]}</p>
              <p className="mt-3">
                <span className="text-3xl font-bold text-gray-900">{Number(form.price) ? inr(finalPrice) : 'Free'}</span>
                <span className="text-sm text-gray-500"> / {durationLabel(form.months)}</span>
              </p>
              {form.discount > 0 && Number(form.price) > 0 && <p className="text-sm text-gray-500 line-through">{inr(form.price)}</p>}
              <ul className="mt-3 space-y-1.5 text-sm text-gray-700">
                {form.benefits.map((b) => (
                  <li key={b} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden="true" />
                    {b}
                  </li>
                ))}
                {!form.benefits.length && <li className="text-gray-400">Benefits appear here</li>}
              </ul>
            </div>
          </Card>
        </div>
      </div>
    </form>
  )
}

