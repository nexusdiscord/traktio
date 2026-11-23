export type Clock = () => Date

/**
 * A clock that follows wall time but never repeats or goes backwards.
 * SQLite comparisons in this app use ISO text ordering, so two events in the
 * same millisecond would otherwise tie and be resolved arbitrarily.
 */
export function createMonotonicClock(source: () => Date = () => new Date()): Clock {
  let lastMs = Number.NEGATIVE_INFINITY

  return () => {
    const wallMs = source().getTime()
    const nextMs = wallMs > lastMs ? wallMs : lastMs + 1
    lastMs = nextMs
    return new Date(nextMs)
  }
}
