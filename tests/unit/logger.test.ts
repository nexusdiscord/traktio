import { describe, expect, it } from 'vitest'
import { redactConfigPath } from '../../src/logger'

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
