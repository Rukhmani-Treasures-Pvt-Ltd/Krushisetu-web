// Creating and changing subscription plans.
import { confirmAction } from './confirm.js'
import { getDb, insertRecord, removeRecord, updateRecord } from './db.js'
import { toast } from './toast.js'

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan'

export function savePlan(fields, id) {
  if (id) {
    updateRecord('plans', id, fields)
    toast(`${fields.name} updated`)
    return id
  }
  const taken = new Set(getDb().plans.map((p) => p.id))
  let newId = slug(fields.name)
  for (let n = 2; taken.has(newId); n++) newId = `${slug(fields.name)}-${n}`
  insertRecord('plans', { id: newId, createdAt: new Date().toISOString(), ...fields })
  toast(`${fields.name} created`)
  return newId
}

export function setPlanStatus(plan, status) {
  updateRecord('plans', plan.id, { status })
  toast(`${plan.name} ${status === 'active' ? 'activated' : 'deactivated'}`)
}

export function duplicatePlan(plan) {
  const { id: _id, createdAt: _created, ...fields } = plan
  return savePlan({ ...fields, name: `${plan.name} (Copy)`, status: 'inactive', popular: false, benefits: [...plan.benefits] })
}

// A plan with subscribers cannot be deleted, only deactivated.
export async function deletePlan(plan, after) {
  const users = getDb().subscriptions.filter((s) => s.planId === plan.id).length
  if (users) {
    toast(`${plan.name} has ${users} subscriptions. Deactivate it instead.`, 'error')
    return
  }
  const ok = await confirmAction({ title: `Delete ${plan.name}?`, text: 'This plan has never been bought. It will be removed permanently.', danger: true, confirmLabel: 'Delete' })
  if (ok === false) return
  removeRecord('plans', plan.id)
  toast(`${plan.name} deleted`)
  after?.()
}

export const planPerks = [
  ['priorityListing', 'Priority in search & listings'],
  ['verifiedBadge', 'Verified badge on profile'],
  ['contactDetails', 'View contact details'],
  ['analytics', 'Advanced analytics'],
  ['support', 'Priority support'],
]

export const planAudience = { farmer: 'Farmers', buyer: 'Buyers', both: 'Farmers & Buyers' }
export const durationLabel = (months) => (Number(months) === 12 ? '1 Year' : `${months} Month${Number(months) === 1 ? '' : 's'}`)
