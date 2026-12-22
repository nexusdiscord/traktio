import { hashPassword } from '../src/web/password'

const password = process.argv[2]
const rawIterations = process.argv[3]
const iterations = rawIterations === undefined ? undefined : Number(rawIterations)
if (!password || (iterations !== undefined && (!Number.isInteger(iterations) || iterations <= 0))) {
  console.error('Usage: bun scripts/hash-password.ts <password> [iterations]')
  process.exitCode = 1
} else {
  console.log(await hashPassword(password, iterations))
}
