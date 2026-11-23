import { cpSync } from 'node:fs'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'src', 'db', 'migrations')
const target = path.join(root, 'dist', 'db', 'migrations')

// Remove stale files so a deleted or renamed migration cannot linger in dist.
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
cpSync(source, target, { recursive: true })

console.log(`copied ${readdirSync(target).length} migration(s) to dist/db/migrations`)
