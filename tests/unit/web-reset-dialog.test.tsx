import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  DangerZoneCard,
  RESET_CONFIRM_PHRASE,
  ResetDataDialog,
  canConfirmReset,
} from '../../web/src/components/ResetDataDialog'

describe('canConfirmReset', () => {
  it('matches only the exact confirmation phrase', () => {
    expect(RESET_CONFIRM_PHRASE).toBe('RESET ALL DATA')
    expect(canConfirmReset('RESET ALL DATA')).toBe(true)
    expect(canConfirmReset('')).toBe(false)
    expect(canConfirmReset('reset all data')).toBe(false)
    expect(canConfirmReset('RESET ALL DATA ')).toBe(false)
    expect(canConfirmReset('RESET')).toBe(false)
  })
})

describe('DangerZoneCard', () => {
  it('explains the reset consequences and offers the reset action', () => {
    const html = renderToStaticMarkup(<DangerZoneCard onReset={() => undefined} />)

    expect(html).toContain('Danger zone')
    expect(html).toContain('watch history')
    expect(html).toContain('Trakt connection')
    expect(html).toContain('Old add-on links stop working')
    expect(html).toContain('Environment settings are kept')
    expect(html).toContain('>Reset all data<')
  })
})

describe('ResetDataDialog', () => {
  const base = {
    phrase: '',
    error: '',
    onPhraseChange: () => undefined,
    onConfirm: () => undefined,
    onClose: () => undefined,
  }

  it('renders an accessible modal with the typed phrase input', () => {
    const html = renderToStaticMarkup(<ResetDataDialog {...base} />)

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('aria-label="Reset all data?"')
    expect(html).toContain('cannot be undone')
    expect(html).toContain('Type RESET ALL DATA to confirm')
    expect(html).toContain('id="reset-confirmation"')
    expect(html).toContain('Cancel')
    expect(html).toContain('aria-label="Close"')
  })

  it('keeps confirm disabled until the exact phrase is entered', () => {
    const mismatch = renderToStaticMarkup(<ResetDataDialog {...base} phrase="reset all data" />)
    const match = renderToStaticMarkup(<ResetDataDialog {...base} phrase="RESET ALL DATA" />)
    const mismatchSubmit = mismatch.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? ''
    const matchSubmit = match.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? ''

    expect(mismatchSubmit).toContain('disabled')
    expect(matchSubmit).not.toContain('disabled')
  })

  it('shows errors and disables controls while busy', () => {
    const html = renderToStaticMarkup(
      <ResetDataDialog {...base} phrase="RESET ALL DATA" busy error="Unable to reset." />,
    )

    expect(html).toContain('role="alert"')
    expect(html).toContain('Unable to reset.')
    expect(html).toContain('Resetting…')
    const controls = html.match(/<(?:button|input)[^>]*>/g) ?? []
    for (const control of controls) expect(control).toContain('disabled')
  })
})
