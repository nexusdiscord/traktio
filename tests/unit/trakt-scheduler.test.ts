import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test'
import { startTraktSyncScheduler, type TraktSyncService } from '../../src/trakt/sync'

const FIVE_SECONDS = 5_000
const SIX_HOURS = 6 * 60 * 60 * 1000

function schedulerHarness(isAutoSyncEnabled: () => boolean) {
  const syncNow = vi.fn(async () => ({ imported: 0, updated: 0, unchanged: 0, skipped: 0 }))
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  const scheduler = startTraktSyncScheduler(
    { syncNow } as unknown as TraktSyncService,
    logger,
    isAutoSyncEnabled,
  )
  return { syncNow, logger, scheduler }
}

describe('Trakt sync scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs an initial sync after five seconds and repeats every six hours', () => {
    const { syncNow, scheduler } = schedulerHarness(() => true)

    vi.advanceTimersByTime(FIVE_SECONDS - 1)
    expect(syncNow).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(syncNow).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(SIX_HOURS)
    expect(syncNow).toHaveBeenCalledTimes(2)

    scheduler.stop()
  })

  it('skips automatic syncs while disabled and resumes on the next interval', () => {
    let enabled = false
    const { syncNow, scheduler } = schedulerHarness(() => enabled)

    vi.advanceTimersByTime(FIVE_SECONDS)
    vi.advanceTimersByTime(SIX_HOURS)
    expect(syncNow).not.toHaveBeenCalled()

    enabled = true
    vi.advanceTimersByTime(SIX_HOURS)
    expect(syncNow).toHaveBeenCalledTimes(1)

    scheduler.stop()
  })

  it('stops both the initial and interval timers', () => {
    const { syncNow, scheduler } = schedulerHarness(() => true)

    scheduler.stop()
    vi.advanceTimersByTime(24 * 60 * 60 * 1000)

    expect(syncNow).not.toHaveBeenCalled()
  })
})
