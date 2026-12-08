import { useState } from 'react'
import { Send } from 'lucide-react'
import { addNote } from '../lib/actions.js'
import { toast } from '../lib/toast.js'
import { Button } from './basics.jsx'
import { Field, Select, Textarea } from './Form.jsx'
import { Modal } from './Overlay.jsx'

const templates = {
  '': '',
  verify: 'Namaste! Please upload your documents in the KrushiSetu app to get the Verified badge.',
  plan: 'Your KrushiSetu plan is ending soon. Renew now to keep your listings on top.',
  listing: 'Your crop listing needs clearer photos. Please update it in the app.',
}

// Sends an SMS / WhatsApp / app message (front-end preview: it is saved as a note).
export function MessageDialog({ open, onClose, user, adminName }) {
  const [channel, setChannel] = useState('SMS')
  const [template, setTemplate] = useState('')
  const [text, setText] = useState('')
  function send() {
    addNote(user, `${channel} sent: “${text.trim()}”`, adminName, { quiet: true })
    toast(`Message sent to ${user.name} by ${channel}`)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Send message to ${user.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Send} onClick={send} disabled={!text.trim()}>
            Send
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Send by">{({ id }) => <Select id={id} options={['SMS', 'WhatsApp', 'In-App Notification', 'Email']} value={channel} onChange={(e) => setChannel(e.target.value)} />}</Field>
        <Field label="Template">
          {({ id }) => (
            <Select
              id={id}
              options={[['', 'Write my own'], ['verify', 'Upload documents'], ['plan', 'Plan expiring'], ['listing', 'Improve listing']]}
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value)
                setText(templates[e.target.value])
              }}
            />
          )}
        </Field>
        <Field label="Message" required className="sm:col-span-2" hint={`${text.length}/320 characters · to +91 ${user.phone}`}>
          {({ id }) => <Textarea id={id} rows={4} maxLength={320} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  )
}
