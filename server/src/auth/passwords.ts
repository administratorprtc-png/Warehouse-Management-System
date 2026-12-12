import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2'
import bcrypt from 'bcryptjs'

export async function hashPassword(password: string): Promise<string> {
  return argonHash(password)
}

export function isLegacyHash(hash: string): boolean {
  return hash.startsWith('$2')
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (hash.startsWith('$argon2')) {
    try {
      return await argonVerify(hash, password)
    } catch {
      return false
    }
  }

  if (isLegacyHash(hash)) {
    return bcrypt.compare(password, hash)
  }

  return false
}
