import { cpSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

cpSync(
  path.join(root, 'src', 'db', 'migrations'),
  path.join(root, 'dist', 'db', 'migrations'),
  { recursive: true },
)
