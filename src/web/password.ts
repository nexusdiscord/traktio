export function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, 'argon2id')
}

export async function verifyPassword(password: unknown, expectedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0) {
    return false
  }

  try {
    return await Bun.password.verify(password, expectedHash)
  } catch {
    return false
  }
}
