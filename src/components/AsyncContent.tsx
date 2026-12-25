import type { ReactNode } from 'react'
import type { ResourceState } from '../lib/useApiResource'

export function AsyncContent<T>({ state, isEmpty, retry, children }: {
  state: ResourceState<T>; isEmpty?: (data: T) => boolean; retry: () => void; children: (data: T) => ReactNode
}) {
  if (state.status === 'loading') return <p role="status" className="py-8 text-muted">Loading…</p>
  if (state.status === 'error') return (
    <div role="alert" className="rounded-2xl border border-line p-5">
      <p>{state.message}</p>
      <button type="button" onClick={retry} className="mt-3 font-semibold underline">Try again</button>
    </div>
  )
  if (isEmpty?.(state.data)) return <p role="status" className="py-8 text-muted">Nothing here yet.</p>
  return <>{children(state.data)}</>
}
