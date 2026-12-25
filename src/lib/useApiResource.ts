import { useEffect, useState } from 'react'
import type { z } from 'zod'
import { apiRequest } from './api'

export type ResourceState<T> = { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; message: string }

// Pass a module-level schema; changing the path cancels the previous request.
export function useApiResource<T>(path: `/api/${string}`, schema: z.ZodType<T>) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ path: string; attempt: number; state: ResourceState<T> } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setResult(null)
    void apiRequest(path, schema, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setResult({ path, attempt, state: { status: 'success', data } }) },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ path, attempt, state: { status: 'error', message: error instanceof Error ? error.message : 'Unable to load this content.' } })
      },
    )
    return () => controller.abort()
  }, [path, schema, attempt])
  const state: ResourceState<T> = result?.path === path && result.attempt === attempt ? result.state : { status: 'loading' }
  return { state, reload: () => setAttempt((value) => value + 1) }
}
