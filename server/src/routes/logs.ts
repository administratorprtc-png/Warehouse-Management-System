import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { withUser } from '../db.js'
import { authUser, requireAdmin, requireOperational } from '../auth/middleware.js'

const rangeQuery = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
})

const monitoringQuery = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
})

const archiveBody = z.object({ weekEnding: z.string().min(1) })

export async function logRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/logs/rows', { preHandler: requireOperational }, async (request) => {
    const query = rangeQuery.parse(request.query)
    const user = authUser(request)
    const { rows } = await withUser(user.id, (client) =>
      client.query('select * from public.get_log_rows($1, $2)', [
        query.from ?? null,
        query.to ?? null,
      ])
    )
    return rows
  })

  app.get('/api/logs/monitoring', { preHandler: requireOperational }, async (request) => {
    const query = monitoringQuery.parse(request.query)
    const user = authUser(request)
    const { rows } = await withUser(user.id, (client) =>
      client.query('select * from public.get_monitoring_events($1, $2)', [
        query.from,
        query.to,
      ])
    )
    return rows
  })

  app.post(
    '/api/logs/archive',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const body = archiveBody.parse(request.body)
      const user = authUser(request)
      await withUser(user.id, (client) =>
        client.query('select public.archive_week($1)', [body.weekEnding])
      )
      return reply.code(204).send()
    }
  )
}
