export interface RateLimiter {
  (key: string, now: number): boolean
  size(): number
}

export function createRateLimiter(
  limit: number,
  windowMs: number,
): RateLimiter {
  const requests = new Map<string, number[]>()
  let lastSweep = Number.NEGATIVE_INFINITY

  function sweep(now: number): void {
    // Prune expired keys periodically so idle clients cannot grow the map forever.
    if (now - lastSweep < windowMs) {
      return
    }
    lastSweep = now
    for (const [key, timestamps] of requests) {
      if (timestamps.every((timestamp) => timestamp <= now - windowMs)) {
        requests.delete(key)
      }
    }
  }

  const allow = (key: string, now: number): boolean => {
    sweep(now)
    const recent = (requests.get(key) ?? []).filter((timestamp) => timestamp > now - windowMs)
    if (recent.length >= limit) {
      requests.set(key, recent)
      return false
    }
    recent.push(now)
    requests.set(key, recent)
    return true
  }

  allow.size = () => requests.size
  return allow
}
