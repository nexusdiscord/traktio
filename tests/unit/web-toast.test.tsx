import { beforeEach, describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { toast } from 'sonner'
import { TOASTER_PROPS, ToastHost } from '../../web/src/components/ToastHost'
import { notify, notifyError } from '../../web/src/toast'

interface ToastRecord {
  id: number | string
  title?: unknown
  type?: string
}

function activeToasts(): ToastRecord[] {
  return toast.getToasts() as unknown as ToastRecord[]
}

describe('ToastHost', () => {
  it('renders the Sonner notifications region', () => {
    const html = renderToStaticMarkup(<ToastHost />)

    expect(html).toContain('aria-label="Notifications alt+T"')
    expect(html).toContain('aria-live="polite"')
  })

  it('uses the dark Traktio theme in the bottom-right corner without close buttons', () => {
    expect(TOASTER_PROPS.theme).toBe('dark')
    expect(TOASTER_PROPS.position).toBe('bottom-right')
    expect(TOASTER_PROPS.closeButton).toBe(false)
    expect(TOASTER_PROPS.richColors).toBe(true)
    expect(TOASTER_PROPS.className).toBe('traktio-toaster')
    expect(JSON.stringify(TOASTER_PROPS.style)).toBe('{"--width":"320px"}')
    expect(TOASTER_PROPS.toastOptions?.className).toBe('traktio-toast')
  })
})

describe('toast helpers', () => {
  beforeEach(() => {
    toast.dismiss()
  })

  it('shows a normal toast', () => {
    const id = notify('Added to Picks.')
    const active = activeToasts()

    expect(active).toHaveLength(1)
    expect(active[0]?.id).toBe(id)
    expect(active[0]?.title).toBe('Added to Picks.')
    expect(active[0]?.type).toBeUndefined()
  })

  it('shows the error message as an error toast', () => {
    const id = notifyError(new Error('Unable to open title details.'), 'Fallback')
    const active = activeToasts()

    expect(active).toHaveLength(1)
    expect(active[0]?.id).toBe(id)
    expect(active[0]?.title).toBe('Unable to open title details.')
    expect(active[0]?.type).toBe('error')
  })

  it('falls back when the error is not an Error instance', () => {
    notifyError('unknown failure', 'Unable to add to the watchlist.')

    expect(activeToasts()[0]?.title).toBe('Unable to add to the watchlist.')
    expect(activeToasts()[0]?.type).toBe('error')
  })
})
