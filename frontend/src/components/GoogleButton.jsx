import { useEffect, useRef } from 'react'
import { loadGoogleScript } from '../lib/google.js'
import { useLanguage } from '../lib/language.js'

// Google's own "Continue with Google" button (Google Identity Services). Google keeps one callback
// per page, so it calls the handlers of the button on screen.
const handlers = { credential: null, error: null }
let readyFor = null

export function GoogleIcon({ className = 'size-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3a7.2 7.2 0 0 1-10.71-3.78h-4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.35 14.31a7.2 7.2 0 0 1 0-4.62v-3.1h-4a12 12 0 0 0 0 10.82l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.35 6.59l4 3.1A7.15 7.15 0 0 1 12 4.77Z" />
    </svg>
  )
}

// onCredential(idToken) after the person picks their Google account; onError('script') if Google's
// script could not load.
function GoogleButton({ clientId, onCredential, onError, text = 'continue_with' }) {
  const box = useRef(null)
  const language = useLanguage()

  useEffect(() => {
    handlers.credential = onCredential
    handlers.error = onError
  })

  useEffect(() => {
    let live = true
    loadGoogleScript().then(
      (google) => {
        if (!live || !box.current) return
        if (readyFor !== clientId) {
          google.initialize({
            client_id: clientId,
            callback: (response) => handlers.credential?.(response.credential),
            ux_mode: 'popup',
            auto_select: false,
            cancel_on_tap_outside: true,
          })
          readyFor = clientId
        }
        box.current.replaceChildren()
        google.renderButton(box.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text,
          logo_alignment: 'center',
          locale: language,
          width: Math.min(400, box.current.offsetWidth || 320),
        })
      },
      () => live && handlers.error?.('script'),
    )
    return () => {
      live = false
    }
  }, [clientId, language, text])

  return <div ref={box} className="flex min-h-11 w-full justify-center" />
}

export default GoogleButton
