import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadDotEnv } from '../../src/env'

const temporaryDirs: string[] = []
const touched = ['TRAKTIO_TEST_BASE_URL', 'TRAKTIO_TEST_PORT'] as const

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'traktio-env-'))
  temporaryDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const key of touched) {
    delete process.env[key]
  }
  for (const dir of temporaryDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('loadDotEnv', () => {
  it('memuat variabel dari file .env yang ada', () => {
    const dir = tempDir()
    writeFileSync(
      path.join(dir, '.env'),
      ['TRAKTIO_TEST_BASE_URL=http://localhost:7000', 'TRAKTIO_TEST_PORT=7000'].join('\n'),
    )

    expect(loadDotEnv(dir)).toBe(true)
    expect(process.env.TRAKTIO_TEST_BASE_URL).toBe('http://localhost:7000')
    expect(process.env.TRAKTIO_TEST_PORT).toBe('7000')
  })

  it('tidak gagal bila .env tidak ada', () => {
    const dir = tempDir()

    expect(() => loadDotEnv(dir)).not.toThrow()
    expect(loadDotEnv(dir)).toBe(false)
  })

  it('tidak menimpa environment yang sudah diset', () => {
    const dir = tempDir()
    writeFileSync(path.join(dir, '.env'), 'TRAKTIO_TEST_BASE_URL=http://dari-file:7000')
    process.env.TRAKTIO_TEST_BASE_URL = 'http://dari-shell:7000'

    loadDotEnv(dir)

    expect(process.env.TRAKTIO_TEST_BASE_URL).toBe('http://dari-shell:7000')
  })

  it('mengabaikan file .env yang rusak tanpa menghentikan startup', () => {
    const dir = tempDir()
    writeFileSync(path.join(dir, '.env'), 'TRAKTIO_TEST_BASE_URL=http://localhost:7000\nini-bukan-baris-valid')

    expect(() => loadDotEnv(dir)).not.toThrow()
  })
})
