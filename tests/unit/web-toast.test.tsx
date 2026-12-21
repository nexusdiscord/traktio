import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Toast } from '../../web/src/components/Toast'

describe('Toast', () => {
  it('renders nothing without a message', () => {
    expect(renderToStaticMarkup(<Toast message="" />)).toBe('')
  })

  it('renders a normal alert with the message and a dismiss control', () => {
    const html = renderToStaticMarkup(<Toast message="Added to Picks." onClose={() => undefined} />)

    expect(html).toContain('class="toast toast-normal"')
    expect(html).not.toContain('toast-danger')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Added to Picks.')
    expect(html).toContain('aria-label="Dismiss"')
  })

  it('renders a danger alert when requested', () => {
    const html = renderToStaticMarkup(
      <Toast message="Title not found" variant="danger" onClose={() => undefined} />,
    )

    expect(html).toContain('class="toast toast-danger"')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Title not found')
  })
})
