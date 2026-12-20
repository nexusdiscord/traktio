import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Toast } from '../../web/src/components/Toast'

describe('Toast', () => {
  it('renders nothing without a message', () => {
    expect(renderToStaticMarkup(<Toast message="" />)).toBe('')
  })

  it('renders an alert with the message and a dismiss control', () => {
    const html = renderToStaticMarkup(<Toast message="Title not found" onClose={() => undefined} />)

    expect(html).toContain('class="toast"')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Title not found')
    expect(html).toContain('aria-label="Dismiss"')
  })
})
