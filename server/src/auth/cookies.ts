import type { FastifyReply } from 'fastify'
import { config } from '../config.js'

const ACCESS_COOKIE = 'wms_at'
const REFRESH_COOKIE = 'wms_rt'

const baseOptions = {
  path: '/',
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: config.cookieSecure,
}

export function setAuthCookies(
  reply: FastifyReply,
  accessToken: string,
  refreshToken: string
): void {
  reply.setCookie(ACCESS_COOKIE, accessToken, {
    ...baseOptions,
    maxAge: config.accessTokenTtlSeconds,
  })

  reply.setCookie(REFRESH_COOKIE, refreshToken, {
    ...baseOptions,
    maxAge: config.refreshTokenDays * 24 * 60 * 60,
  })
}

export function clearAuthCookies(reply: FastifyReply): void {
  reply.clearCookie(ACCESS_COOKIE, baseOptions)
  reply.clearCookie(REFRESH_COOKIE, baseOptions)
}

export { ACCESS_COOKIE, REFRESH_COOKIE }
