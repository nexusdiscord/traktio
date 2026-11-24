import fs from 'node:fs'
import path from 'node:path'

/**
 * Loads variables from a .env file without ever overriding values that are
 * already present in the environment, so shell/CI configuration always wins.
 * Missing or unreadable files are ignored: a .env file is optional.
 */
export function loadDotEnv(dir = process.cwd()): boolean {
  const file = path.join(dir, '.env')
  if (!fs.existsSync(file)) {
    return false
  }

  try {
    process.loadEnvFile(file)
    return true
  } catch {
    // A malformed .env must not prevent the server from starting.
    return false
  }
}
