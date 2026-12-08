// Creating and updating farmer–buyer connections.
import { confirmAction } from './confirm.js'
import { getDb, nextId, setCollection, updateMany, updateRecord } from './db.js'
import { toast } from './toast.js'

export function createConnection(fields, { quiet = false } = {}) {
  const now = new Date().toISOString()
  const connection = {
    id: nextId('connections', 'CN'),
    listingId: '',
    requirementId: '',
    type: 'direct',
    initiatedBy: 'admin',
    status: 'connected',
    stage: 'Initial Contact',
    createdAt: now,
    updatedAt: now,
    followUps: [],
    messages: 0,
    remarks: '',
    ...fields,
  }
  setCollection('connections', (list) => [...list, connection])
  if (!quiet) toast(`Connection ${connection.id} created`)
  return connection
}

// Connects several farmers to one requirement at once (Match Farmers screen).
export function connectFarmers(requirement, farmerIds) {
  const created = farmerIds.map((farmerId) => {
    const response = requirement.responses.find((r) => r.farmerId === farmerId)
    return createConnection(
      {
        farmerId, buyerId: requirement.buyerId, requirementId: requirement.id, type: 'requirement', crop: requirement.crop,
        quantity: response?.quantity ?? requirement.quantity, unit: requirement.unit, price: response?.price ?? requirement.price,
      },
      { quiet: true },
    )
  })
  if (requirement.status === 'open') updateRecord('requirements', requirement.id, { status: 'matched' })
  toast(`${created.length} connection${created.length === 1 ? '' : 's'} created`)
  return created
}

export function setConnectionStatus(ids, status, extra = {}) {
  updateMany('connections', ids, { status, updatedAt: new Date().toISOString(), ...extra })
  const words = { connected: 'approved', cancelled: 'cancelled', closed: 'closed', in_discussion: 'moved to discussion' }
  toast(`${ids.length === 1 ? ids[0] : `${ids.length} connections`} ${words[status] ?? status}`)
}

export async function rejectRequests(ids) {
  const reason = await confirmAction({ title: ids.length === 1 ? `Reject request ${ids[0]}?` : `Reject ${ids.length} requests?`, text: 'Both sides are told the request was not accepted.', danger: true, confirmLabel: 'Reject', reason: 'Reason (optional note)' })
  if (reason === false) return
  setConnectionStatus(ids, 'cancelled', { stage: 'Cancelled', remarks: reason })
}

export function addFollowUp(connection, followUp) {
  updateRecord('connections', connection.id, (c) => ({
    followUps: [...c.followUps, { id: `${c.id}-${Date.now()}`, ...followUp }].sort((a, b) => a.at.localeCompare(b.at)),
    updatedAt: new Date().toISOString(),
  }))
  toast(followUp.status === 'pending' ? 'Follow-up scheduled' : 'Follow-up recorded')
}

export function completeFollowUp(connection, followUpId) {
  updateRecord('connections', connection.id, (c) => ({ followUps: c.followUps.map((f) => (f.id === followUpId ? { ...f, status: 'completed', at: new Date().toISOString() } : f)) }))
  toast('Follow-up marked done')
}

export const connectionExists = (farmerId, buyerId, requirementId) =>
  getDb().connections.some((c) => c.farmerId === farmerId && c.buyerId === buyerId && (!requirementId || c.requirementId === requirementId) && c.status !== 'cancelled')
