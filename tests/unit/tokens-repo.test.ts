import { Database } from 'bun:sqlite'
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

afterEach(() => db?.close())

describe('tokens repository', () => {
  it('createToken mengembalikan record dengan id', () => {
    const record = createToken(db, 'hash-1', NOW, 'dashboard')

    expect(record.id).toBeGreaterThan(0)
    expect(record).toEqual({
      id: record.id,
      tokenHash: 'hash-1',
      label: 'dashboard',
      createdAt: NOW,
      lastSeenAt: null,
    })
  })

  it('createToken tanpa label menyimpan null', () => {
    expect(createToken(db, 'hash-1', NOW).label).toBeNull()
  })

  it('findTokenByHash menemukan record dan null bila tidak ada', () => {
    const created = createToken(db, 'hash-1', NOW, 'dashboard')

    expect(findTokenByHash(db, 'hash-1')).toEqual(created)
    expect(findTokenByHash(db, 'hash-lain')).toBeNull()
  })

  it('findTokenIdByRawToken mengembalikan id dan mengisi last_seen_at', () => {
    const raw = 'token-mentah'
    const created = createToken(db, hashToken(raw), NOW)

    expect(findTokenIdByRawToken(db, raw, SEEN)).toBe(created.id)
    expect(findTokenByHash(db, hashToken(raw))?.lastSeenAt).toBe(SEEN)
  })

  it('findTokenIdByRawToken memakai waktu sekarang bila now tidak diberikan', () => {
    const raw = 'token-mentah'
    createToken(db, hashToken(raw), NOW)

    expect(findTokenIdByRawToken(db, raw)).toBeGreaterThan(0)

    const seen = findTokenByHash(db, hashToken(raw))?.lastSeenAt
    expect(seen).not.toBeNull()
    expect(Number.isNaN(Date.parse(seen as string))).toBe(false)
  })

  it('findTokenIdByRawToken mengembalikan null untuk token asal-asalan', () => {
    expect(findTokenIdByRawToken(db, 'asal-asalan', SEEN)).toBeNull()
  })

  it('findTokenIdByRawToken mengembalikan null untuk string kosong dan bukan string', () => {
    expect(findTokenIdByRawToken(db, '', SEEN)).toBeNull()
    expect(findTokenIdByRawToken(db, undefined as unknown as string, SEEN)).toBeNull()
  })

  it('touchToken memperbarui last_seen_at', () => {
    const created = createToken(db, 'hash-1', NOW)

    touchToken(db, created.id, SEEN)

    expect(findTokenByHash(db, 'hash-1')?.lastSeenAt).toBe(SEEN)
  })

  it('regeneratePrimaryToken menyimpan nilai token mentah agar bisa ditampilkan lagi', () => {
    const raw = 'token-mentah'

    const id = regeneratePrimaryToken(db, hashToken(raw), NOW, raw)

    expect(getPrimaryTokenValue(db)).toBe(raw)
    expect(findTokenIdByRawToken(db, raw, SEEN)).toBe(id)
  })

  it('regeneratePrimaryToken mengganti nilai token lama', () => {
    regeneratePrimaryToken(db, hashToken('lama'), NOW, 'lama')

    regeneratePrimaryToken(db, hashToken('baru'), NOW, 'baru')

    expect(getPrimaryTokenValue(db)).toBe('baru')
  })

  it('getPrimaryTokenValue mengembalikan null tanpa token atau tanpa nilai tersimpan', () => {
    expect(getPrimaryTokenValue(db)).toBeNull()

    createToken(db, 'hash-1', NOW)

    expect(getPrimaryTokenValue(db)).toBeNull()
  })
})
