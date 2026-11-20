export function createRateLimiter(
  limit: number,
  windowMs: number,
): (key: string, now: number) => boolean {
  const requests = new Map<string, number[]>()

  return (key, now) => {
    const recent = (requests.get(key) ?? []).filter((timestamp) => timestamp > now - windowMs)
    if (recent.length >= limit) {
      requests.set(key, recent)
      return false
    }
    recent.push(now)
    requests.set(key, recent)
    return true
  }
}
