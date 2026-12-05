import { useLocation } from 'react-router'

// Link props that open a listing in the pop-up on top of the current page.
// The id goes in the URL (?listing=), so Back closes the pop-up and the link can be shared.
export function useListingLink() {
  const { pathname, search } = useLocation()
  return (id) => {
    const params = new URLSearchParams(search)
    params.set('listing', id)
    return { to: { pathname, search: `?${params}` }, state: { listingDialog: true }, preventScrollReset: true }
  }
}
