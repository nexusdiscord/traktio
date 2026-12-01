import { describe, expect, it } from 'bun:test'
import {
  buildConfigSegment,
  buildInstallUrl,
  buildStremioUrl,
} from '../../src/domain/install'

describe('install URL helpers', () => {
  it('mengode config token sebagai segmen path yang dapat dibaca kembali', () => {
    const segment = buildConfigSegment('token_abc-123')

    expect(JSON.parse(decodeURIComponent(segment))).toEqual({ token: 'token_abc-123' })
  })

  it('membuat URL manifest dari base URL', () => {
    expect(buildInstallUrl('http://localhost:7000', 'abc'))
      .toBe(`http://localhost:7000/${buildConfigSegment('abc')}/manifest.json`)
  })

  it('mengubah skema http atau https menjadi stremio', () => {
    expect(buildStremioUrl('https://x/y/manifest.json')).toBe('stremio://x/y/manifest.json')
    expect(buildStremioUrl('http://localhost:7000/manifest.json')).toBe('stremio://localhost:7000/manifest.json')
  })
})
