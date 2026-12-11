import { useCallback, useEffect, useState } from 'react'

/**
 * Load async service data while exposing explicit loading, error, and retry state.
 * `deps` controls when the loader runs again; `reload()` forces another attempt.
 */
export default function useAsyncResult(load, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision((value) => value + 1), [])

  useEffect(() => {
    let active = true
    setState((previous) => ({ ...previous, error: null, loading: true }))

    Promise.resolve()
      .then(load)
      .then((data) => {
        if (active) setState({ data, error: null, loading: false })
      })
      .catch((error) => { if (active) setState({ data: null, error, loading: false }) })

    return () => { active = false }
    // The caller supplies the intentional reload dependencies; load closures are recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, revision])

  return { ...state, reload }
}
