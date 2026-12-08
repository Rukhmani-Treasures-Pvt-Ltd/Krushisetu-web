import { useSearchParams } from 'react-router'

// A value kept in the URL (?tab=…), so tabs and filters can be linked to and survive reloads.
export function useParam(name, fallback = '') {
  const [params, setParams] = useSearchParams()
  const value = params.get(name) ?? fallback
  const setValue = (next) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (next === fallback || next === '' || next == null) copy.delete(name)
        else copy.set(name, next)
        if (name !== 'page') copy.delete('page')
        return copy
      },
      { replace: true, preventScrollReset: true },
    )
  return [value, setValue]
}
