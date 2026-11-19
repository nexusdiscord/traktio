import { createApp } from './app'
import { loadConfig } from './config'
import { createLogger } from './logger'

const config = loadConfig(process.env)
const logger = createLogger()
const app = createApp({ config })

app.listen(config.port, () => {
  logger.info('traktio listening', { port: config.port, baseUrl: config.baseUrl })
})
