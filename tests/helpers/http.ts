import type { Hono } from 'hono'
import type { AppEnv } from '../../src/deps'

type JsonResponse = {
  status: number
  body: any
  text: string
  headers: Record<string, any>
}

class HonoRequest implements PromiseLike<JsonResponse> {
  private readonly headers = new Headers()
  private body: BodyInit | undefined

  constructor(
    private readonly app: Hono<AppEnv>,
    private readonly method: string,
    private readonly url: string,
    private readonly cookieJar?: Map<string, string>,
  ) {}

  set(name: string, value: string): this {
    this.headers.set(name, value)
    return this
  }

  send(body: unknown): this {
    if (typeof body === 'string') {
      this.body = body
    } else {
      this.body = JSON.stringify(body)
      if (!this.headers.has('content-type')) this.headers.set('content-type', 'application/json')
    }
    return this
  }

  then<TResult1 = JsonResponse, TResult2 = never>(
    onfulfilled?: ((value: JsonResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected)
  }

  private async execute(): Promise<JsonResponse> {
    if (this.cookieJar?.size && !this.headers.has('cookie')) {
      this.headers.set('cookie', [...this.cookieJar].map(([name, value]) => `${name}=${value}`).join('; '))
    }
    const response = await this.app.request(this.url, {
      method: this.method,
      headers: this.headers,
      body: this.body,
    })
    const text = await response.text()
    let body: any = text
    if (response.headers.get('content-type')?.includes('json') && text.length > 0) {
      try { body = JSON.parse(text) } catch { /* Keep the original response text. */ }
    }

    const headers: JsonResponse['headers'] = {}
    response.headers.forEach((value, name) => { headers[name] = value })
    const setCookies = response.headers.getSetCookie()
    if (setCookies.length) headers['set-cookie'] = setCookies
    if (this.cookieJar) {
      for (const cookie of setCookies) {
        const [pair] = cookie.split(';', 1)
        const separator = pair.indexOf('=')
        if (separator < 1) continue
        const name = pair.slice(0, separator)
        const value = pair.slice(separator + 1)
        if (value === '' || /expires=thu, 01 jan 1970/i.test(cookie)) this.cookieJar.delete(name)
        else this.cookieJar.set(name, value)
      }
    }
    return { status: response.status, body, text, headers }
  }
}

class HonoAgent {
  private readonly cookies = new Map<string, string>()
  constructor(private readonly app: Hono<AppEnv>) {}
  get(url: string) { return new HonoRequest(this.app, 'GET', url, this.cookies) }
  post(url: string) { return new HonoRequest(this.app, 'POST', url, this.cookies) }
  put(url: string) { return new HonoRequest(this.app, 'PUT', url, this.cookies) }
  patch(url: string) { return new HonoRequest(this.app, 'PATCH', url, this.cookies) }
  delete(url: string) { return new HonoRequest(this.app, 'DELETE', url, this.cookies) }
}

function request(app: Hono<AppEnv>) {
  return {
    get: (url: string) => new HonoRequest(app, 'GET', url),
    post: (url: string) => new HonoRequest(app, 'POST', url),
    put: (url: string) => new HonoRequest(app, 'PUT', url),
    patch: (url: string) => new HonoRequest(app, 'PATCH', url),
    delete: (url: string) => new HonoRequest(app, 'DELETE', url),
  }
}

request.agent = (app: Hono<AppEnv>) => new HonoAgent(app)

export default request
