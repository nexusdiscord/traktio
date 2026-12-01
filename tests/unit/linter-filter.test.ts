import { afterEach, describe, expect, it, vi } from 'bun:test'
import {
  isStaleSdkManifestWarning,
  withSuppressedManifestWarnings,
} from '../../src/addon/linterFilter'

afterEach(() => vi.restoreAllMocks())

describe('SDK manifest linter filter', () => {
  it('mengenali hanya warning linter yang diketahui keliru untuk resource event', () => {
    expect(isStaleSdkManifestWarning('WARNING: manifest.resources: unknown value player')).toBe(true)
    expect(isStaleSdkManifestWarning('WARNING: manifest.resources: unknown value library')).toBe(true)
  })

  it('tidak menganggap warning lain sebagai stale', () => {
    expect(isStaleSdkManifestWarning('WARNING: manifest.resources: unknown value foo')).toBe(false)
    expect(isStaleSdkManifestWarning('WARNING: manifest.types: unknown value weird')).toBe(false)
    expect(isStaleSdkManifestWarning('some other log')).toBe(false)
    expect(isStaleSdkManifestWarning('WARNING: manifest.resources: unknown value player extra')).toBe(false)
  })

  it('menutup hanya warning stale dan meneruskan log lain', () => {
    const logged: unknown[][] = []
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { logged.push(args) })

    withSuppressedManifestWarnings(() => {
      console.log('WARNING:', 'manifest.resources: unknown value player')
      console.log('WARNING:', 'manifest.resources: unknown value library')
      console.log('WARNING:', 'manifest.resources: unknown value stream')
      console.log('setup complete')
    })

    expect(logged).toEqual([
      ['WARNING:', 'manifest.resources: unknown value stream'],
      ['setup complete'],
    ])
  })

  it('mengembalikan nilai dan memulihkan console.log walau fungsi gagal', () => {
    const original = console.log
    expect(withSuppressedManifestWarnings(() => 'value')).toBe('value')
    expect(console.log).toBe(original)

    expect(() => withSuppressedManifestWarnings(() => { throw new Error('boom') })).toThrow('boom')
    expect(console.log).toBe(original)
  })
})
