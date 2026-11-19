import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'
import { loadConfig } from '../../src/config'

describe('GET /healthz', () => {
  it('membalas 200 dengan { ok: true }', async () => {
    const app = createApp({ config: loadConfig({ BASE_URL: 'http://localhost:7000' }) })

    const res = await request(app).get('/healthz')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
  })
})
