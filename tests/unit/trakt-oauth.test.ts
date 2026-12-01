import { describe, expect, it } from 'bun:test'
import { createCodeChallenge, createCodeVerifier, createOAuthState, isValidOAuthState } from '../../src/trakt/oauth'

describe('Trakt OAuth state', () => {
  it('creates a fresh 256-bit hex state and compares it safely', () => {
    const state = createOAuthState()
    expect(state).toMatch(/^[a-f0-9]{64}$/)
    expect(isValidOAuthState(state, state)).toBe(true)
    expect(isValidOAuthState(state, createOAuthState())).toBe(false)
  })

  it('rejects missing or malformed state values', () => {
    expect(isValidOAuthState(undefined, 'x')).toBe(false)
    expect(isValidOAuthState('x', 'x')).toBe(false)
    expect(isValidOAuthState(createOAuthState(), undefined)).toBe(false)
  })

  it('creates an RFC 7636 verifier and S256 challenge', () => {
    const verifier = createCodeVerifier()
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(createCodeChallenge(verifier)).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(createCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'))
      .toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})
