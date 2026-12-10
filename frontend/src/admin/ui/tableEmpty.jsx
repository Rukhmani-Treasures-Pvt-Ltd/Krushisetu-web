import { LoadError, Loading } from './Live.jsx'

// What a table shows when it has no rows: loading, an error, or (undefined) the normal "nothing found".
export function tableEmpty({ status, error, reload }, noun) {
  if (status === 'loading') return <Loading label={`Loading ${noun}…`} />
  if (status === 'error') return <LoadError error={error} onRetry={reload} />
  return undefined
}
