import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

function loadPg() {
  try {
    return require('pg')
  } catch {
    return require(path.resolve(__dirname, '../server/node_modules/pg'))
  }
}

const { Pool } = loadPg()

const PUBLIC_TABLES_IN_ORDER = [
  'profiles',
  'locators',
  'parts_master',
  'labels',
  'scan_pending',
  'items',
  'outbound_transactions',
  'item_relocations',
  'inventory_lot',
  'trx_current',
  'out_prepare',
  'throw_allocation',
  'log_entry',
  'log_archive',
  'output_archive',
]

function quoteIdent(name) {
  return `"${name.replace(/"/g, '""')}"`
}

async function getCommonColumns(source, target, tableName) {
  const sql = `
    select column_name
      from information_schema.columns
     where table_schema = 'public'
       and table_name = $1
       and is_generated = 'NEVER'
     order by ordinal_position
  `
  const [srcRes, tgtRes] = await Promise.all([
    source.query(sql, [tableName]),
    target.query(sql, [tableName]),
  ])
  const targetCols = new Set(tgtRes.rows.map((r) => r.column_name))
  return srcRes.rows.map((r) => r.column_name).filter((col) => targetCols.has(col))
}

async function countRows(client, schema, table) {
  const { rows } = await client.query(
    `select count(*)::bigint as count from ${quoteIdent(schema)}.${quoteIdent(table)}`
  )
  return Number(rows[0]?.count ?? 0)
}

async function migrateUsers(source, target) {
  const { rows } = await source.query(`
    select id, email, encrypted_password, created_at
      from auth.users
     where deleted_at is null
     order by created_at asc
  `)

  let inserted = 0
  for (const row of rows) {
    if (!row.email || !row.encrypted_password) continue
    const res = await target.query(
      `insert into public.users (id, email, password_hash, created_at)
       values ($1, lower(trim($2)), $3, coalesce($4, now()))
       on conflict (id) do nothing`,
      [row.id, row.email, row.encrypted_password, row.created_at]
    )
    inserted += res.rowCount ?? 0
  }
  console.log(`[users] source=${rows.length}, inserted=${inserted}`)
}

async function migrateTable(source, target, tableName, batchSize = 500) {
  const columns = await getCommonColumns(source, target, tableName)
  if (columns.length === 0) {
    console.log(`[${tableName}] skipped (no shared columns)`)
    return
  }

  const colList = columns.map(quoteIdent).join(', ')
  const { rows } = await source.query(
    `select ${colList} from public.${quoteIdent(tableName)}`
  )

  await target.query(`alter table public.${quoteIdent(tableName)} disable trigger user`)
  let inserted = 0
  try {
    for (let offset = 0; offset < rows.length; offset += batchSize) {
      const batch = rows.slice(offset, offset + batchSize)
      for (const row of batch) {
        const placeholders = columns.map((_, idx) => `$${idx + 1}`).join(', ')
        const values = columns.map((col) => row[col])
        const res = await target.query(
          `insert into public.${quoteIdent(tableName)} (${colList})
           values (${placeholders})
           on conflict do nothing`,
          values
        )
        inserted += res.rowCount ?? 0
      }
    }
  } finally {
    await target.query(`alter table public.${quoteIdent(tableName)} enable trigger user`)
  }

  console.log(`[${tableName}] source=${rows.length}, inserted=${inserted}`)
}

async function verifyParity(source, target) {
  console.log('\n--- Parity Check ---')
  let mismatch = false

  const srcUsers = await source.query(
    `select count(*)::bigint as count from auth.users where deleted_at is null`
  )
  const tgtUsers = await countRows(target, 'public', 'users')
  const srcUserCount = Number(srcUsers.rows[0]?.count ?? 0)
  const userOk = srcUserCount <= tgtUsers
  if (!userOk) mismatch = true
  console.log(`users: source=${srcUserCount}, target=${tgtUsers} ${userOk ? 'OK' : 'MISMATCH'}`)

  for (const tableName of PUBLIC_TABLES_IN_ORDER) {
    const [srcCount, tgtCount] = await Promise.all([
      countRows(source, 'public', tableName),
      countRows(target, 'public', tableName),
    ])
    const ok = srcCount <= tgtCount
    if (!ok) mismatch = true
    console.log(`${tableName}: source=${srcCount}, target=${tgtCount} ${ok ? 'OK' : 'MISMATCH'}`)
  }

  const fkChecks = [
    {
      name: 'profiles -> users',
      sql: `select count(*)::bigint as orphans from public.profiles p left join public.users u on u.id = p.id where u.id is null`,
    },
    {
      name: 'items -> locators',
      sql: `select count(*)::bigint as orphans from public.items i left join public.locators l on l.id = i.locator_id where i.locator_id is not null and l.id is null`,
    },
    {
      name: 'outbound_transactions -> locators',
      sql: `select count(*)::bigint as orphans from public.outbound_transactions o left join public.locators l on l.id = o.locator_id where o.locator_id is not null and l.id is null`,
    },
  ]

  for (const check of fkChecks) {
    const { rows } = await target.query(check.sql)
    const orphans = Number(rows[0]?.orphans ?? 0)
    if (orphans > 0) mismatch = true
    console.log(`FK ${check.name}: orphans=${orphans} ${orphans === 0 ? 'OK' : 'FAIL'}`)
  }

  if (mismatch) {
    process.exitCode = 1
    console.error('\nParity check found mismatches!')
  } else {
    console.log('\nParity check passed!')
  }
}

async function main() {
  const mode = process.argv[2]
  if (mode !== '--migrate' && mode !== '--verify') {
    console.log('Usage: node scripts/migrate-supabase-to-pg.mjs [--migrate | --verify]')
    console.log('Required env: SOURCE_DATABASE_URL (Supabase direct :5432), TARGET_DATABASE_URL (Postgres 16)')
    process.exit(1)
  }

  const sourceUrl = process.env.SOURCE_DATABASE_URL?.trim()
  const targetUrl = process.env.TARGET_DATABASE_URL?.trim()
  if (!sourceUrl || !targetUrl) {
    console.error('Set SOURCE_DATABASE_URL and TARGET_DATABASE_URL first.')
    process.exit(1)
  }

  const sourcePool = new Pool({ connectionString: sourceUrl, ssl: { rejectUnauthorized: false } })
  const targetPool = new Pool({ connectionString: targetUrl })

  try {
    const source = await sourcePool.connect()
    const target = await targetPool.connect()

    try {
      if (mode === '--migrate') {
        await target.query('begin')
        try {
          await migrateUsers(source, target)
          for (const tableName of PUBLIC_TABLES_IN_ORDER) {
            await migrateTable(source, target, tableName)
          }
          await target.query('commit')
        } catch (err) {
          await target.query('rollback')
          throw err
        }
      }

      await verifyParity(source, target)
    } finally {
      source.release()
      target.release()
    }
  } finally {
    await sourcePool.end()
    await targetPool.end()
  }
}

main().catch((err) => {
  console.error('Migration failed:', err)
  process.exit(1)
})

