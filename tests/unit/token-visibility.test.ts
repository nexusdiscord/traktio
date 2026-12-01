import { describe, expect, it } from 'bun:test'
import { tokenRevealAction } from '../../web/src/tokenVisibility'

describe('token reveal visibility', () => {
  it('hides a visible token without requesting it again', () => {
    expect(tokenRevealAction('secret-token')).toBe('hide')
  })

  it('reveals a token only when none is currently visible', () => {
    expect(tokenRevealAction('')).toBe('reveal')
  })
})
