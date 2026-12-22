import type { Database } from '../../src/db'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { openDatabase } from '../../src/db'
import { migrate } from '../../src/db/migrate'
import {
  createToken,
  findTokenByHash,
  findTokenIdByRawToken,
  getPrimaryTokenValue,
  regeneratePrimaryToken,
  touchToken,
} from '../../src/db/tokens'
import { hashToken } from '../../src/domain/token'

const NOW = '2026-11-20T00:00:00.000Z'
const SEEN = '2026-11-20T01:02:03.000Z'

let db: Database

beforeEach(async () => {
  db = openDatabase(':memory:')
  await migrate(db)
})

afterEach(async () => db?.close())

describe('tokens repository', () => {
  it('createToken mengembalikan record dengan id', async () => {
    const record = await createToken(db, 'hash-1', NOW, 'dashboard')

    expect(record.id).toBeGreaterThan(0)
    expect(record).toEqual({
      id: record.id,
      tokenHash: 'hash-1',
      label: 'dashboard',
      createdAt: NOW,
      lastSeenAt: null,
    })
  })

  it('createToken tanpa label menyimpan null', async () => {
    expect((await createToken(db, 'hash-1', NOW)).label).toBeNull()
  })

  it('findTokenByHash menemukan record dan null bila tidak ada', async () => {
    const created = await createToken(db, 'hash-1', NOW, 'dashboard')

    expect(await findTokenByHash(db, 'hash-1')).toEqual(created)
    expect(await findTokenByHash(db, 'hash-lain')).toBeNull()
  })

  it('findTokenIdByRawToken mengembalikan id dan mengisi last_seen_at', async () => {
    const raw = 'token-mentah'
    const created = await createToken(db, hashToken(raw), NOW)

    expect(await findTokenIdByRawToken(db, raw, SEEN)).toBe(created.id)
    expect((await findTokenByHash(db, hashToken(raw)))?.lastSeenAt).toBe(SEEN)
  })

  it('findTokenIdByRawToken memakai waktu sekarang bila now tidak diberikan', async () => {
    const raw = 'token-mentah'
    await createToken(db, hashToken(raw), NOW)

    expect(await findTokenIdByRawToken(db, raw)).toBeGreaterThan(0)

    const seen = (await findTokenByHash(db, hashToken(raw)))?.lastSeenAt
    expect(seen).not.toBeNull()
    expect(Number.isNaN(Date.parse(seen as string))).toBe(false)
  })

  it('findTokenIdByRawToken mengembalikan null untuk token asal-asalan', async () => {
    expect(await findTokenIdByRawToken(db, 'asal-asalan', SEEN)).toBeNull()
  })

  it('findTokenIdByRawToken mengembalikan null untuk string kosong dan bukan string', async () => {
    expect(await findTokenIdByRawToken(db, '', SEEN)).toBeNull()
    expect(await findTokenIdByRawToken(db, undefined as unknown as string, SEEN)).toBeNull()
  })

  it('touchToken memperbarui last_seen_at', async () => {
    const created = await createToken(db, 'hash-1', NOW)

    await touchToken(db, created.id, SEEN)

    expect((await findTokenByHash(db, 'hash-1'))?.lastSeenAt).toBe(SEEN)
  })

  it('regeneratePrimaryToken menyimpan nilai token mentah agar bisa ditampilkan lagi', async () => {
    const raw = 'token-mentah'

    const id = await regeneratePrimaryToken(db, hashToken(raw), NOW, raw)

    expect(await getPrimaryTokenValue(db)).toBe(raw)
    expect(await findTokenIdByRawToken(db, raw, SEEN)).toBe(id)
  })

  it('regeneratePrimaryToken mengganti nilai token lama', async () => {
    await regeneratePrimaryToken(db, hashToken('lama'), NOW, 'lama')

    await regeneratePrimaryToken(db, hashToken('baru'), NOW, 'baru')

    expect(await getPrimaryTokenValue(db)).toBe('baru')
  })

  it('getPrimaryTokenValue mengembalikan null tanpa token atau tanpa nilai tersimpan', async () => {
    expect(await getPrimaryTokenValue(db)).toBeNull()

    await createToken(db, 'hash-1', NOW)

    expect(await getPrimaryTokenValue(db)).toBeNull()
  })
})
