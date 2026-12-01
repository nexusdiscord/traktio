import request from '../helpers/http'
import { describe, expect, it } from 'bun:test'
import { createApp } from '../../src/app'
import { createTestContext } from '../helpers/context'

describe('GET /healthz', () => {
  it('membalas 200 dengan { ok: true }', async () => {
    const ctx = await createTestContext()
    try {
      const app = createApp(ctx.deps)
      const res = await request(app).get('/healthz')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
    } finally {
      ctx.db.close()
    }
  })
})
