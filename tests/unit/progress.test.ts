import { describe, expect, it } from 'bun:test'
import { applyPlayerEvent, parseVideoId, type ProgressRow } from '../../src/domain/progress'

const base = { tokenId: 1, type: 'movie' as const, now: '2026-11-19T10:00:00.000Z' }
const row = (p: Partial<ProgressRow>): ProgressRow => ({
  tokenId: 1, videoId: 'tt1', metaId: 'tt1', type: 'movie',
  season: null, episode: null, episodeTitle: null,
  positionMs: 0, durationMs: 0, state: 'in_progress', updatedAt: base.now, ...p,
})

describe('parseVideoId', () => {
  it('mengenali film', () => {
    expect(parseVideoId('tt0133093')).toEqual({ metaId: 'tt0133093', season: null, episode: null })
  })
  it('mengenali episode serial', () => {
    expect(parseVideoId('tt0898266:9:17')).toEqual({ metaId: 'tt0898266', season: 9, episode: 17 })
  })
  it('menangani id berprefix', () => {
    expect(parseVideoId('kitsu:4646:1:2')).toEqual({ metaId: 'kitsu:4646', season: 1, episode: 2 })
    expect(parseVideoId('local:abc')).toEqual({ metaId: 'local:abc', season: null, episode: null })
  })
})

describe('applyPlayerEvent', () => {
  it('menyimpan progres saat mulai', () => {
    const next = applyPlayerEvent(null, { ...base, videoId: 'tt1', action: 'start', positionMs: 600_000, durationMs: 6_000_000 })
    expect(next).toMatchObject({ state: 'in_progress', positionMs: 600_000, metaId: 'tt1' })
  })
  it('menandai watched pada 90 persen', () => {
    const next = applyPlayerEvent(null, { ...base, videoId: 'tt1', action: 'stop', positionMs: 5_500_000, durationMs: 6_000_000 })
    expect(next?.state).toBe('watched')
  })
  it('tidak menurunkan watched pada event berikutnya', () => {
    const prev = row({ positionMs: 6_000_000, durationMs: 6_000_000, state: 'watched' })
    const next = applyPlayerEvent(prev, { ...base, videoId: 'tt1', action: 'start', positionMs: 3_000_000, durationMs: 6_000_000 })
    expect(next).toMatchObject({ state: 'watched', positionMs: 6_000_000 })
  })
  it('menurunkan ke in_progress saat menonton ulang dari awal', () => {
    const prev = row({ positionMs: 6_000_000, durationMs: 6_000_000, state: 'watched' })
    const next = applyPlayerEvent(prev, { ...base, videoId: 'tt1', action: 'start', positionMs: 120_000, durationMs: 6_000_000 })
    expect(next).toMatchObject({ state: 'in_progress', positionMs: 120_000 })
  })
  it('tidak memundurkan posisi', () => {
    const prev = row({ positionMs: 3_000_000, durationMs: 6_000_000 })
    const next = applyPlayerEvent(prev, { ...base, videoId: 'tt1', action: 'pause', positionMs: 1_800_000, durationMs: 6_000_000 })
    expect(next?.positionMs).toBe(3_000_000)
  })
  it('mengabaikan pause berposisi rendah yang datang terlambat', () => {
    const prev = row({ positionMs: 3_600_000, durationMs: 6_000_000 })
    const next = applyPlayerEvent(prev, {
      ...base, videoId: 'tt1', action: 'pause', positionMs: 180_000, durationMs: 6_000_000,
    })
    expect(next).toMatchObject({ state: 'in_progress', positionMs: 3_600_000 })
  })
  it('tidak menurunkan watched pada stop berposisi rendah yang terlambat', () => {
    const prev = row({ positionMs: 6_000_000, durationMs: 6_000_000, state: 'watched' })
    const next = applyPlayerEvent(prev, {
      ...base, videoId: 'tt1', action: 'stop', positionMs: 180_000, durationMs: 6_000_000,
    })
    expect(next).toMatchObject({ state: 'watched', positionMs: 6_000_000 })
  })
  it('membatasi progres lama bila durasi berubah menjadi lebih pendek', () => {
    const prev = row({ positionMs: 5_000_000, durationMs: 6_000_000 })
    const next = applyPlayerEvent(prev, {
      ...base, videoId: 'tt1', action: 'pause', positionMs: 2_000_000, durationMs: 3_000_000,
    })
    expect(next).toMatchObject({ positionMs: 3_000_000, durationMs: 3_000_000, state: 'watched' })
  })
  it('mengabaikan durasi nol tanpa merusak progres', () => {
    const prev = row({ positionMs: 600_000, durationMs: 6_000_000 })
    expect(applyPlayerEvent(prev, { ...base, videoId: 'tt1', action: 'stop', positionMs: 900_000, durationMs: 0 })).toBe(prev)
    expect(applyPlayerEvent(null, { ...base, videoId: 'tt1', action: 'stop', positionMs: 900_000, durationMs: 0 })).toBeNull()
  })
  it('membatasi posisi pada durasi', () => {
    const next = applyPlayerEvent(null, { ...base, videoId: 'tt1', action: 'stop', positionMs: 7_000_000, durationMs: 6_000_000 })
    expect(next).toMatchObject({ positionMs: 6_000_000, state: 'watched' })
  })

  it('memulai dari posisi baru saat mark unwatched tertunda lebih baru dari progres', () => {
    const prev = row({ positionMs: 5_400_000, durationMs: 6_000_000, state: 'watched' })
    const next = applyPlayerEvent(prev, {
      ...base,
      videoId: 'tt1',
      action: 'start',
      positionMs: 5_000,
      durationMs: 6_000_000,
      pendingMark: { state: 'unwatched', updatedAt: '2026-11-19T09:59:00.000Z' },
    })

    expect(next).toMatchObject({ state: 'in_progress', positionMs: 5_000 })
  })

  it('tidak memakai posisi lama saat mark watched tertunda belum diekspansi', () => {
    const prev = row({
      positionMs: 600_000,
      durationMs: 6_000_000,
      state: 'in_progress',
      updatedAt: '2026-11-19T09:00:00.000Z',
    })
    const next = applyPlayerEvent(prev, {
      ...base,
      videoId: 'tt1',
      action: 'pause',
      positionMs: 900_000,
      durationMs: 6_000_000,
      pendingMark: { state: 'watched', updatedAt: '2026-11-19T09:59:00.000Z' },
    })

    expect(next).toMatchObject({ state: 'watched', positionMs: 6_000_000 })
  })

  it('mengabaikan mark yang lebih lama dari progres terakhir', () => {
    const prev = row({ positionMs: 3_000_000, durationMs: 6_000_000, updatedAt: '2026-11-19T10:00:00.000Z' })
    const next = applyPlayerEvent(prev, {
      ...base,
      videoId: 'tt1',
      action: 'pause',
      positionMs: 3_600_000,
      durationMs: 6_000_000,
      pendingMark: { state: 'watched', updatedAt: '2026-11-19T09:00:00.000Z' },
    })

    expect(next).toMatchObject({ state: 'in_progress', positionMs: 3_600_000 })
  })
})
