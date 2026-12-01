import { describe, expect, it, vi } from 'bun:test'
import { createLogger, redactConfigPath } from '../../src/logger'

describe('redactConfigPath', () => {
  it('mengganti segmen config terenkode dengan <config>', () => {
    expect(redactConfigPath('/%7B%22token%22%3A%22abc%22%7D/manifest.json')).toBe(
      '/<config>/manifest.json',
    )
  })

  it('tidak mengubah path biasa', () => {
    expect(redactConfigPath('/manifest.json')).toBe('/manifest.json')
  })
})

function capture() {
  const lines: string[] = []
  const stream = { write: (chunk: string) => { lines.push(chunk); return true } }
  return { lines, stream, logger: createLogger({ out: stream, err: stream }) }
}

describe('createLogger', () => {
  it('menulis JSON dengan level, time, message, dan fields', () => {
    const { lines, logger } = capture()

    logger.info('halo', { port: 7000 })

    const record = JSON.parse(lines[0])
    expect(record).toMatchObject({ level: 'info', message: 'halo', port: 7000 })
    expect(record.time).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('tidak melempar saat field berisi BigInt atau objek melingkar', () => {
    const { lines, logger } = capture()
    const circular: Record<string, unknown> = {}
    circular.self = circular

    expect(() => logger.error('gagal', { count: 10n, circular })).not.toThrow()

    const record = JSON.parse(lines[0])
    expect(record).toMatchObject({ level: 'error', message: 'gagal' })
    expect(JSON.stringify(record)).toContain('gagal')
  })

  it('menetralkan nilai yang gagal diserialisasi tanpa kehilangan pesan', () => {
    const { lines, logger } = capture()
    const hostile = { toJSON() { throw new Error('boom') } }

    expect(() => logger.warn('masih tercatat', { hostile })).not.toThrow()
    expect(JSON.parse(lines[0])).toMatchObject({ level: 'warn', message: 'masih tercatat' })
  })

  it('tidak salah menyebut objek yang dipakai berulang sebagai circular', () => {
    const { lines, logger } = capture()
    const shared = { id: 7 }

    logger.info('dua referensi', { first: shared, second: shared })

    const record = JSON.parse(lines[0])
    expect(record.first).toEqual({ id: 7 })
    expect(record.second).toEqual({ id: 7 })
  })

  it('tetap menandai siklus sebenarnya di dalam satu field', () => {
    const { lines, logger } = capture()
    const loop: Record<string, unknown> = { name: 'loop' }
    loop.self = loop
    const shared = { id: 7 }

    logger.info('campuran', { nodes: { a: shared, b: shared }, loop })

    const record = JSON.parse(lines[0])
    expect(record.nodes).toEqual({ a: { id: 7 }, b: { id: 7 } })
    expect(record.loop).toEqual({ name: 'loop', self: '[circular]' })
  })

  it('mempertahankan Date sebagai string ISO, bukan objek kosong', () => {
    const { lines, logger } = capture()
    const at = new Date('2026-11-24T06:00:00.000Z')

    logger.info('waktu', { at, nested: { at } })

    const record = JSON.parse(lines[0])
    expect(record.at).toBe('2026-11-24T06:00:00.000Z')
    expect(record.nested).toEqual({ at: '2026-11-24T06:00:00.000Z' })
  })

  it('tidak membiarkan caller menimpa level, message, atau time', () => {
    const { lines, logger } = capture()

    logger.error('asli', {
      level: 'debug',
      message: 'palsu',
      time: '1999-01-01T00:00:00.000Z',
    })

    const record = JSON.parse(lines[0])
    expect(record.level).toBe('error')
    expect(record.message).toBe('asli')
    expect(record.time).not.toBe('1999-01-01T00:00:00.000Z')
  })

  it('tidak melempar saat stream menolak tulisan', () => {
    const stream = { write: () => { throw new Error('EPIPE') } }
    const logger = createLogger({ out: stream, err: stream })

    expect(() => logger.info('x')).not.toThrow()
  })

  it('mengarahkan warn dan error ke stream error', () => {
    const out: string[] = []
    const err: string[] = []
    const logger = createLogger({
      out: { write: (chunk: string) => { out.push(chunk); return true } },
      err: { write: (chunk: string) => { err.push(chunk); return true } },
    })

    logger.info('a')
    logger.warn('b')
    logger.error('c')

    expect(out).toHaveLength(1)
    expect(err).toHaveLength(2)
  })
})
