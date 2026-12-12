import { describe, expect, it } from 'vitest'
import { signAccessToken, verifyAccessToken } from './jwt.js'

describe('jwt', () => {
  it('signs and verifies access claims', async () => {
    const token = await signAccessToken({
      sub: '00000000-0000-0000-0000-000000000001',
      role: 'staff',
      approved: true,
      name: 'User',
      nik: 'USER',
    })

    const claims = await verifyAccessToken(token)
    expect(claims.sub).toBe('00000000-0000-0000-0000-000000000001')
    expect(claims.role).toBe('staff')
    expect(claims.approved).toBe(true)
    expect(claims.nik).toBe('USER')
  })

  it('rejects a tampered token', async () => {
    const token = await signAccessToken({
      sub: '00000000-0000-0000-0000-000000000001',
      role: 'staff',
      approved: true,
      name: 'User',
      nik: 'USER',
    })

    await expect(verifyAccessToken(`${token}x`)).rejects.toThrow()
  })
})
