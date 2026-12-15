import { useLocation } from 'react-router'

// Link props that open a listing in the pop-up on top of the current page.
// The id goes in the URL (?listing=), so Back closes the pop-up and the link can be shared.
// `from: 'sponsored'` marks a click on a sponsored card, so the boost's click rate can be counted.
export function useListingLink() {
  const { pathname, search } = useLocation()
  return (id, { from } = {}) => {
    const params = new URLSearchParams(search)
    params.set('listing', id)
    return { to: { pathname, search: `?${params}` }, state: { listingDialog: true, from }, preventScrollReset: true }
  }
}
