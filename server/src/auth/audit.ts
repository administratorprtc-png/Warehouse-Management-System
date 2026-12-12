import { withApi } from '../db.js'

export async function writeAuditLog(params: {
  actorId: string
  action: string
  targetId?: string | null
  metadata?: Record<string, unknown>
  ip?: string | null
}): Promise<void> {
  try {
    await withApi((client) =>
      client.query('select public.api_write_audit_log($1, $2, $3, $4::jsonb, $5)', [
        params.actorId,
        params.action,
        params.targetId ?? null,
        JSON.stringify(params.metadata ?? {}),
        params.ip ?? null,
      ])
    )
  } catch (error) {
    // Do not break primary admin flow if 002_api_hardening.sql has not been applied yet.
    console.warn('Audit log write skipped:', error instanceof Error ? error.message : error)
  }
}

