import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConfirmDialog } from '../../web/src/components/ConfirmDialog'
import { needsDeleteConfirmation } from '../../web/src/components/CustomCatalogs'

describe('ConfirmDialog', () => {
  it('renders an accessible confirmation dialog with message and actions', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="Delete Test Picks?"
        message="This catalog contains 3 titles. Deleting it cannot be undone."
        confirmLabel="Delete catalog"
        onConfirm={() => undefined}
        onClose={() => undefined}
      />,
    )

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('aria-label="Delete Test Picks?"')
    expect(html).toContain('This catalog contains 3 titles. Deleting it cannot be undone.')
    expect(html).toContain('Delete catalog')
    expect(html).toContain('Cancel')
    expect(html).toContain('aria-label="Close"')
    expect(html).toContain('confirm-dialog-danger')
  })

  it('disables every action while the action is busy', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="Delete Test Picks?"
        message="This catalog contains 3 titles. Deleting it cannot be undone."
        confirmLabel="Delete catalog"
        busy
        onConfirm={() => undefined}
        onClose={() => undefined}
      />,
    )

    const buttons = html.match(/<button[^>]*>/g) ?? []
    expect(buttons).toHaveLength(3)
    for (const button of buttons) expect(button).toContain('disabled')
  })

  it('uses custom button labels', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="Remove saved key?"
        message="The saved key will be removed."
        confirmLabel="Remove key"
        cancelLabel="Keep it"
        onConfirm={() => undefined}
        onClose={() => undefined}
      />,
    )

    expect(html).toContain('>Remove key<')
    expect(html).toContain('>Keep it<')
  })
})

describe('needsDeleteConfirmation', () => {
  it('requires confirmation when the catalog still has titles', () => {
    expect(needsDeleteConfirmation({ itemCount: 1 })).toBe(true)
    expect(needsDeleteConfirmation({ itemCount: 12 })).toBe(true)
  })

  it('allows direct deletion for an empty catalog', () => {
    expect(needsDeleteConfirmation({ itemCount: 0 })).toBe(false)
  })
})
