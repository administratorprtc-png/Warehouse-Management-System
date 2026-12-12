import { SignJWT, jwtVerify } from 'jose'
import { config } from '../config.js'

const secret = new TextEncoder().encode(config.jwtSecret)

export interface AccessClaims {
  sub: string
  role: string
  approved: boolean
  name: string
  nik: string
}

export async function signAccessToken(claims: AccessClaims): Promise<string> {
  return new SignJWT({
    role: claims.role,
    approved: claims.approved,
    name: claims.name,
    nik: claims.nik,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${config.accessTokenTtlSeconds}s`)
    .sign(secret)
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, secret)
  const sub = payload.sub
  if (!sub) throw new Error('Missing subject')

  return {
    sub,
    role: String(payload.role ?? ''),
    approved: Boolean(payload.approved),
    name: String(payload.name ?? ''),
    nik: String(payload.nik ?? ''),
  }
}
