import { afterEach, describe, expect, it, vi } from 'vitest'
import { getProgress } from '../../src/db/progress'
import { createTestContext } from '../helpers/context'
import type { Deps } from '../../src/deps'
import type { MetaInfo } from '../../src/metadata/types'
import { getMetaMark } from '../../src/db/library'
import type Database from 'better-sqlite3'
import { createAddonInterface } from '../../src/addon/handlers'

describe('Traktio event handlers', () => {
  let cleanup: (() => void) | undefined

  afterEach(() => cleanup?.())

  it('menyimpan progres dari event player', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()

    const res = await ctx.addon.get(
      'player', 'movie', 'tt1',
      { action: 'stop', currentTime: '3300000', duration: '6000000' },
      { token },
    )

    expect(res).toEqual({ success: true })
    expect(getProgress(ctx.db, tokenId, 'tt1')).toMatchObject({
      state: 'in_progress',
      positionMs: 3_300_000,
      durationMs: 6_000_000,
    })
  })

  it('selalu sukses untuk durasi nol atau hilang dan tidak membuat progres', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()

    expect(await ctx.addon.get(
      'player', 'movie', 'tt1', { action: 'stop', currentTime: '1000' }, { token },
    )).toEqual({ success: true })
    expect(await ctx.addon.get(
      'player', 'movie', 'tt1', { action: 'stop', currentTime: 'x', duration: 'y' }, { token },
    )).toEqual({ success: true })
    expect(getProgress(ctx.db, tokenId, 'tt1')).toBeNull()
  })

  it('mencatat event library watched dan mengubah progres', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()

    const res = await ctx.addon.get(
      'library', 'movie', 'tt1',
      { action: 'watched' },
      { token },
    )

    expect(res).toEqual({ success: true })
    expect(getProgress(ctx.db, tokenId, 'tt1')?.state).toBe('watched')
  })

  it('mengabaikan token tidak valid tetapi tetap sukses', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()

    expect(await ctx.addon.get(
      'player', 'movie', 'tt1',
      { action: 'start', currentTime: '0', duration: '1000' },
      { token: 'palsu' },
    )).toEqual({ success: true })
    expect(ctx.db.prepare('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 0 })
  })

  it('mencatat log mentah di tabel events', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()

    await ctx.addon.get(
      'player', 'series', 'tt0898266:9:17',
      { action: 'pause', currentTime: '120000', duration: '600000' },
      { token },
    )

    expect(ctx.db.prepare(`
      SELECT token_id, resource, action, type, meta_id, video_id, position_ms, duration_ms
      FROM events
    `).get()).toEqual({
      token_id: tokenId,
      resource: 'player',
      action: 'pause',
      type: 'series',
      meta_id: 'tt0898266',
      video_id: 'tt0898266:9:17',
      position_ms: 120_000,
      duration_ms: 600_000,
    })
  })

  it('menerima respons segera untuk event watched seluruh serial', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()
    const { token, tokenId } = ctx.newToken()
    let resolveMetadata!: (value: MetaInfo | null) => void
    const pending = new Promise<MetaInfo | null>((resolve) => { resolveMetadata = resolve })
    const metadata: Deps['metadata'] = {
      ensure: vi.fn(() => pending),
      getCached: () => null,
    }
    // Replace the interface after the context helper constructed its default one.
    const addon = (await import('../../src/addon/handlers')).createAddonInterface({
      ...ctx.deps,
      metadata,
    })

    const response = await addon.get(
      'library', 'series', 'tt1', { action: 'watched' }, { token },
    )

    expect(response).toEqual({ success: true })
    expect(getMetaMark(ctx.db, tokenId, 'tt1')).toBe('watched')
    resolveMetadata(null)
  })

  it('tidak mengakui perubahan library bila state lokal gagal disimpan', async () => {
    const ctx = createTestContext()
    cleanup = () => ctx.db.close()
    const { token } = ctx.newToken()
    const brokenDb = new Proxy(ctx.db, {
      get(target, property) {
        if (property === 'prepare') {
          return (sql: string) => {
            if (sql.includes('INSERT INTO library_items')) throw new Error('simulated disk error')
            return target.prepare(sql)
          }
        }
        const value = Reflect.get(target, property, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    }) as Database.Database
    const addon = createAddonInterface({ ...ctx.deps, db: brokenDb })

    const response = await addon.get(
      'library', 'movie', 'tt2', { action: 'libraryAdd' }, { token },
    )

    expect(response).toEqual({ success: false })
    expect(ctx.db.prepare('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 0 })
  })
})
