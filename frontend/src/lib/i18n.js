import { boostText } from '../i18n/boost.js'
import { buyerText } from '../i18n/buyer.js'
import { contentText } from '../i18n/content.js'
import { googleText } from '../i18n/google.js'
import { interestText } from '../i18n/interests.js'
import { suggestText } from '../i18n/suggest.js'
import { supportText } from '../i18n/support.js'
import { nothingText } from '../i18n/nothing.js'
import { notificationText } from '../i18n/notifications.js'
import { paymentText } from '../i18n/payments.js'
import { messages } from '../i18n/messages.js'
import { placeText } from '../i18n/places.js'
import { requirementText } from '../i18n/requirements.js'
import { siteMessages } from '../i18n/site.js'
import { stateNames } from '../i18n/states.js'
import { signupText } from '../pages/auth/signupText.js'
import { useLanguage } from './language.js'

// All text for one language: farmer pages, public pages, the sign-up form (`t.form`) and state names (`t.states`).
const bundles = Object.fromEntries(
  Object.keys(messages).map((id) => [id, { ...messages[id], ...siteMessages[id], form: signupText[id], states: stateNames[id], boost: boostText[id], buyer: buyerText[id], interests: interestText[id], suggest: suggestText[id], nothing: nothingText[id], notes: notificationText[id], support: supportText[id], pay: paymentText[id], google: googleText[id], content: contentText[id], req: requirementText[id], places: placeText[id] }]),
)

export function useT() {
  return bundles[useLanguage()] ?? bundles.en
}
