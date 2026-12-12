import { describe, expect, it } from 'vitest'
import bcrypt from 'bcryptjs'
import { hashPassword, isLegacyHash, verifyPassword } from './passwords.js'

describe('passwords', () => {
  it('hashes with argon2 and verifies', async () => {
    const hash = await hashPassword('secret123')
    expect(hash.startsWith('$argon2')).toBe(true)
    expect(await verifyPassword('secret123', hash)).toBe(true)
    expect(await verifyPassword('wrong', hash)).toBe(false)
  })

  it('accepts legacy bcrypt hashes', async () => {
    const hash = await bcrypt.hash('legacy123', 4)
    expect(isLegacyHash(hash)).toBe(true)
    expect(await verifyPassword('legacy123', hash)).toBe(true)
    expect(await verifyPassword('nope', hash)).toBe(false)
  })

  it('rejects unknown hash formats', async () => {
    expect(await verifyPassword('abc', 'plain-text-hash')).toBe(false)
  })
})
