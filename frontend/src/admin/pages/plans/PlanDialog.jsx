import { useState } from 'react'
import { assignPlan } from '../../lib/billing.js'
import { useDb } from '../../lib/db.js'
import { inr } from '../../lib/format.js'
import { Button } from '../../ui/basics.jsx'
import { Field, Input, Select, Textarea } from '../../ui/Form.jsx'
import { Modal } from '../../ui/Overlay.jsx'

// Change a user's plan, or renew their current one, with a manual payment entry.
export function PlanDialog({ open, onClose, user, renew }) {
  const db = useDb()
  const options = db.plans.filter((p) => p.status === 'active' && p.price > 0 && (p.userType === 'both' || p.userType === user.role))
  const [planId, setPlanId] = useState(renew?.planId ?? options[0]?.id ?? '')
  const plan = db.plans.find((p) => p.id === planId)
  const [months, setMonths] = useState(String(renew ? db.plans.find((p) => p.id === renew.planId)?.months : plan?.months ?? 6))
  const [amount, setAmount] = useState(String(plan?.price ?? 0))
  const [method, setMethod] = useState('Manual (Admin)')
  const [remarks, setRemarks] = useState('')

  function choose(id) {
    const next = db.plans.find((p) => p.id === id)
    setPlanId(id)
    setMonths(String(next.months))
    setAmount(String(next.price))
  }

  function save() {
    assignPlan(user, planId, { months: Number(months), amount: Number(amount) || 0, method, renewFrom: renew, remarks })
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={renew ? `Renew ${plan?.name ?? 'plan'}` : `Change plan for ${user.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!plan}>
            {renew ? 'Renew Subscription' : 'Assign Plan'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan" required>
          {({ id }) => <Select id={id} options={options.map((p) => [p.id, `${p.name} – ${inr(p.price)}`])} value={planId} onChange={(e) => choose(e.target.value)} disabled={Boolean(renew)} />}
        </Field>
        <Field label="Duration" required>
          {({ id }) => <Select id={id} options={[['1', '1 Month'], ['3', '3 Months'], ['6', '6 Months'], ['12', '12 Months']]} value={months} onChange={(e) => setMonths(e.target.value)} />}
        </Field>
        <Field label="Amount Received (₹)" hint="Enter 0 for a complimentary plan.">
          {({ id }) => <Input id={id} type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="Payment Mode">
          {({ id }) => <Select id={id} options={['Manual (Admin)', 'UPI', 'Bank Transfer', 'Cash']} value={method} onChange={(e) => setMethod(e.target.value)} />}
        </Field>
        <Field label="Remarks (optional)" className="sm:col-span-2">
          {({ id }) => <Textarea id={id} rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. paid at the Pune office" />}
        </Field>
      </div>
      {renew && <p className="mt-3 text-xs text-gray-500">The new period starts when the current one ends, so no days are lost.</p>}
    </Modal>
  )
}
