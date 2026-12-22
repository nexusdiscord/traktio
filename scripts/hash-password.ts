import { hashPassword } from '../src/web/password'

const password = process.argv[2]
if (!password) {
  console.error('Usage: bun scripts/hash-password.ts <password>')
  process.exitCode = 1
} else {
  console.log(await hashPassword(password))
}