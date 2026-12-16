// Staff notifications in the admin panel: the same server feed as the website
// (/api/notifications/, signed in with the staff token), and staff alerts in plain English.
import { createNotifications } from '../../lib/notifications.js'
import { fmt } from './format.js'
import { adminApi } from './session.js'

export const staffNotifications = createNotifications(adminApi)

const place = (d) => [d.district, d.state].filter(Boolean).join(', ')
const test = (d) => (d.testMode ? ' (test mode, no payment)' : '')

const staffKinds = {
  new_user: (d) => ({ title: `New ${d.role === 'buyer' ? 'buyer' : 'farmer'}: ${d.name}`, text: place(d) || 'No place given yet' }),
  new_listing: (d) => ({ title: `New listing: ${d.crop}`, text: `${d.farmer}${d.district ? `, ${d.district}` : ''} · ${fmt(d.quantity)} ${d.unit}` }),
  new_requirement: (d) => ({
    title: `New requirement: ${d.crop}`,
    text: `${d.buyer} needs ${fmt(d.quantity)} ${d.unit} in ${d.district} · ${d.farmersTold ? `${fmt(d.farmersTold)} farmer${d.farmersTold === 1 ? '' : 's'} told` : 'no farmer sells it yet'}`,
  }),
  pack_bought: (d) => ({ title: `Contact pack bought: ${d.pack}`, text: `${d.buyer} · ${fmt(d.contacts)} contact${d.contacts === 1 ? '' : 's'}${test(d)}` }),
  boost_bought: (d) => ({ title: `Listing boosted: ${d.crop}`, text: `${d.farmer} · ${d.plan} plan${test(d)}` }),
  broadcast: (d) => ({ title: d.title, text: d.message }),
  new_ticket: (d) => ({ title: `New help ticket #${d.ticketId}${d.priority === 'high' ? ' (high priority)' : ''}`, text: `${d.name} (${d.role === 'buyer' ? 'buyer' : 'farmer'}): ${d.subject}` }),
  ticket_message: (d) => ({ title: d.reopened ? `Ticket #${d.ticketId} reopened` : `New message on ticket #${d.ticketId}`, text: `${d.name}: ${d.subject}` }),
  ticket_assigned: (d) => ({ title: `${d.by} gave you ticket #${d.ticketId}`, text: `${d.name}: ${d.subject}` }),
}

export function staffText(item) {
  const write = staffKinds[item.kind]
  try {
    return write ? write(item.data ?? {}) : { title: item.kind.replaceAll('_', ' '), text: '' }
  } catch {
    return { title: 'Update', text: '' }
  }
}

export const audienceLabels = { all: 'Farmers and buyers', farmer: 'Farmers', buyer: 'Buyers' }

export const sentTo = (b) => [audienceLabels[b.audience], b.district || b.state].filter(Boolean).join(' · ')
