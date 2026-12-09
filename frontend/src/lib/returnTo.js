// Where to go after signing in or signing up, e.g. back to the crop a visitor tried to open.
// Kept for this browser tab only.
const KEY = 'krushisetu.returnTo'

export const rememberReturnTo = (path) => sessionStorage.setItem(KEY, path)

// The saved same-site path, or null.
export function peekReturnTo() {
  const path = sessionStorage.getItem(KEY)
  return path?.startsWith('/') && !path.startsWith('//') ? path : null
}

export const forgetReturnTo = () => sessionStorage.removeItem(KEY)

// The saved path (and forgets it), or null. For event handlers, not render.
export function takeReturnTo() {
  const path = peekReturnTo()
  forgetReturnTo()
  return path
}
