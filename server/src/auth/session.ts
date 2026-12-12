import { createHash, randomBytes } from 'node:crypto'
import { config } from '../config.js'
import { withApi } from '../db.js'

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex')
}

export async function createRefreshToken(
  userId: string,
  userAgent: string | undefined,
  ip: string | undefined
): Promise<string> {
  const raw = randomBytes(48).toString('hex')
  const tokenHash = hashToken(raw)
  const expiresAt = new Date(Date.now() + config.refreshTokenDays * 24 * 60 * 60 * 1000)

  await withApi((client) =>
    client.query(
      `insert into public.auth_sessions (user_id, token_hash, expires_at, user_agent, ip)
       values ($1, $2, $3, $4, $5)`,
      [userId, tokenHash, expiresAt.toISOString(), userAgent ?? null, ip ?? null]
    )
  )

  return raw
}

export async function rotateRefreshToken(
  raw: string
): Promise<{ userId: string; token: string } | null> {
  const tokenHash = hashToken(raw)

  return withApi(async (client) => {
    const { rows } = await client.query<{ id: string; user_id: string }>(
      `select id, user_id
         from public.auth_sessions
        where token_hash = $1
          and revoked_at is null
          and expires_at > now()`,
      [tokenHash]
    )

    const session = rows[0]
    if (!session) return null

    await client.query('update public.auth_sessions set revoked_at = now() where id = $1', [
      session.id,
    ])

    const nextRaw = randomBytes(48).toString('hex')
    const nextHash = hashToken(nextRaw)
    const expiresAt = new Date(Date.now() + config.refreshTokenDays * 24 * 60 * 60 * 1000)

    await client.query(
      `insert into public.auth_sessions (user_id, token_hash, expires_at)
       values ($1, $2, $3)`,
      [session.user_id, nextHash, expiresAt.toISOString()]
    )

    return { userId: session.user_id, token: nextRaw }
  })
}

export async function revokeRefreshToken(raw: string): Promise<void> {
  await withApi((client) =>
    client.query(
      `update public.auth_sessions
          set revoked_at = now()
        where token_hash = $1
          and revoked_at is null`,
      [hashToken(raw)]
    )
  )
}
