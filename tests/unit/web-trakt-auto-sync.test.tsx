import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TraktAutoSyncToggle } from '../../web/src/components/TraktAutoSyncToggle'

describe('TraktAutoSyncToggle', () => {
  it('renders an enabled switch with the automatic sync hint', () => {
    const html = renderToStaticMarkup(<TraktAutoSyncToggle enabled onChange={() => undefined} />)

    expect(html).toContain('role="switch"')
    expect(html).toContain('checked=""')
    expect(html).toContain('aria-describedby="trakt-auto-sync-hint"')
    expect(html).toContain('Auto sync')
    expect(html).toContain('Syncs your Trakt history automatically every 6 hours.')
  })

  it('renders the disabled switch with the manual sync hint', () => {
    const html = renderToStaticMarkup(<TraktAutoSyncToggle enabled={false} />)

    expect(html).not.toContain('checked=""')
    expect(html).toContain('Automatic sync is off. Use Sync now to sync manually.')
    expect(html).not.toContain('disabled=""')
  })

  it('disables the switch while a save is in progress', () => {
    const html = renderToStaticMarkup(<TraktAutoSyncToggle enabled disabled />)

    expect(html).toContain('disabled=""')
  })
})
