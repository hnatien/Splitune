import { type ComponentType, createElement, lazy } from 'react'

/** A lazy component whose chunk can be fetched ahead (12 §10, D6): once fetched it draws at once,
 * where React's lazy would still suspend for a tick and show its fallback. */
export function preloadable<M, P extends object>(
  load: () => Promise<M>,
  pick: (module: M) => ComponentType<P>,
) {
  let loaded: M | undefined
  const fetch = () =>
    load().then((module) => {
      loaded = module
      return module
    })
  const Lazy = lazy(() => fetch().then((module) => ({ default: pick(module) })))
  function Body(props: P) {
    return loaded ? createElement(pick(loaded), props) : createElement(Lazy, props)
  }
  return Object.assign(Body, { fetch })
}

/** Runs `run` once the page is idle (a timeout where there is no requestIdleCallback). */
export function whenIdle(run: () => void) {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run)
  else window.setTimeout(run, 1)
}
