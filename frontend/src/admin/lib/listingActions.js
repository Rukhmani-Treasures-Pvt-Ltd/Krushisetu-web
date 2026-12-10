// Admin changes to buyer requirements (sample data; crop listings use lib/live.js).
import { confirmAction } from './confirm.js'
import { removeRecord, updateMany, updateRecord } from './db.js'
import { toast } from './toast.js'

export function setRequirementStatus(ids, status) {
  updateMany('requirements', ids, { status })
  toast(`${ids.length === 1 ? ids[0] : `${ids.length} requirements`} marked ${status.replace('_', ' ')}`)
}

export async function deleteRequirement(requirement, after) {
  const ok = await confirmAction({ title: `Delete ${requirement.id}?`, text: 'Farmers will no longer see this requirement.', danger: true, confirmLabel: 'Delete' })
  if (ok === false) return
  removeRecord('requirements', requirement.id)
  toast(`${requirement.id} deleted`)
  after?.()
}

export function setResponseStatus(requirement, farmerId, status) {
  updateRecord('requirements', requirement.id, (q) => ({ responses: q.responses.map((r) => (r.farmerId === farmerId ? { ...r, status } : r)) }))
  toast(`Response marked ${status.replace('_', ' ')}`)
}
