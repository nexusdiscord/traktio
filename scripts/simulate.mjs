const baseUrl = process.env.BASE_URL?.replace(/\/+$/, '')
const token = process.env.TOKEN

if (!baseUrl || !token) {
  console.error('Set BASE_URL and TOKEN before running the simulator.')
  process.exitCode = 1
} else {
  const configSegment = encodeURIComponent(JSON.stringify({ token }))

  async function send(resource, type, id, extra) {
    const url = `${baseUrl}/${configSegment}/${resource}/${type}/${encodeURIComponent(id)}/${extra}.json`
    const response = await fetch(url)
    const body = await response.json().catch(() => ({}))
    console.log(`${response.status} ${resource}/${type}/${id}`, body)
    if (!response.ok || body.success === false) {
      process.exitCode = 1
    }
  }

  const event = (action, currentTime, duration) =>
    `action=${action}&currentTime=${currentTime}&duration=${duration}`
  const duration = 6_000_000

  await send('player', 'movie', 'tt1254207', event('start', 600_000, duration))
  await send('player', 'movie', 'tt1254207', event('pause', 2_400_000, duration))
  await send('player', 'movie', 'tt1254207', event('stop', 5_700_000, duration))

  await send('player', 'series', 'tt0898266:1:1', event('start', 300_000, duration))
  await send('player', 'series', 'tt0898266:1:1', event('stop', 3_000_000, duration))
  await send('player', 'series', 'tt0898266:1:2', event('start', 600_000, duration))
  await send('player', 'series', 'tt0898266:1:2', event('pause', 3_000_000, duration))
  await send(
    'library',
    'series',
    'tt0898266',
    'action=watched&videoId=tt0898266%3A1%3A1',
  )
}
