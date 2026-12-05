import { stateNames } from '../i18n/states.js'

// The 28 states and 8 union territories of India. Accounts store these English names.
export const indianStates = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
]

// The name to show for a saved state, in the reader's language (`t` from useT()).
export const stateLabel = (t, state) => (state && t.states[state]) || state

// Dropdown options: the saved value stays English, the label is translated and sorted for the reader.
export function stateOptions(t) {
  const collator = new Intl.Collator(t.locale)
  return indianStates
    .map((value) => ({ value, label: stateLabel(t, value) }))
    .sort((a, b) => collator.compare(a.label, b.label))
}

// Finds a state named in free text such as "Nashik, Maharashtra" or "नाशिक, महाराष्ट्र", in any language.
export function findStateIn(text) {
  const lower = text.toLowerCase()
  return indianStates.find((state) =>
    [state, ...Object.values(stateNames).map((names) => names[state])].some((name) => name && lower.includes(name.toLowerCase())),
  )
}
