import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'

function loadEnvFile(filePath) {
  const env = {}
  if (!fs.existsSync(filePath)) return env

  fs.readFileSync(filePath, 'utf-8')
    .split('\n')
    .forEach((line) => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) return
      const [key, ...rest] = trimmed.split('=')
      if (key && rest.length > 0) env[key.trim()] = rest.join('=').trim()
    })

  return env
}

const envAdminPath = path.resolve(process.cwd(), '.env.admin')
const env = loadEnvFile(envAdminPath)

const supabaseUrl = env.SUPABASE_URL || process.env.SUPABASE_URL
const serviceRoleKey =
  env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
const password = env.WAREHOUSE_PASSWORD || process.env.WAREHOUSE_PASSWORD
const domain = (env.AUTH_EMAIL_DOMAIN || process.env.AUTH_EMAIL_DOMAIN || '')
  .trim()
  .toLowerCase()

if (!supabaseUrl || !serviceRoleKey || !password || !domain) {
  console.error('❌ Lengkapi .env.admin:')
  console.error('SUPABASE_URL=https://xxxx.supabase.co')
  console.error('SUPABASE_SERVICE_ROLE_KEY=...')
  console.error('WAREHOUSE_PASSWORD=password-bersama')
  console.error('AUTH_EMAIL_DOMAIN=warehouse.local')
  process.exit(1)
}

const usersPath = path.resolve(process.cwd(), process.argv[2] || 'users.json')
if (!fs.existsSync(usersPath)) {
  console.error(`❌ File ${usersPath} tidak ditemukan.`)
  console.error('Salin scripts/users.json menjadi users.json lalu isi datanya.')
  process.exit(1)
}

let users
try {
  users = JSON.parse(fs.readFileSync(usersPath, 'utf-8'))
} catch (err) {
  console.error('❌ users.json bukan JSON yang valid:', err.message)
  process.exit(1)
}

if (!Array.isArray(users) || users.length === 0) {
  console.error('❌ users.json harus berisi array user yang tidak kosong.')
  process.exit(1)
}

const seen = new Set()
const prepared = []
for (const [index, user] of users.entries()) {
  const name = String(user.name ?? '').trim()
  const nik = String(user.nik ?? '').trim().replace(/\s+/g, '')
  const role = String(user.role ?? 'user').trim() || 'user'

  if (!name || !nik) {
    console.error(`❌ Baris ${index + 1}: name dan nik wajib diisi.`)
    process.exit(1)
  }
  if (!/^[a-z0-9]+$/i.test(nik)) {
    console.error(`❌ Baris ${index + 1}: NIK hanya boleh huruf dan angka.`)
    process.exit(1)
  }
  if (seen.has(nik.toLowerCase())) {
    console.error(`❌ Baris ${index + 1}: NIK ${nik} duplikat.`)
    process.exit(1)
  }
  seen.add(nik.toLowerCase())

  prepared.push({ name, nik, role, email: `${nik.toLowerCase()}@${domain}` })
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function listAllUsers() {
  const all = []
  const perPage = 1000
  let page = 1

  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage,
    })
    if (error) throw error
    all.push(...data.users)
    if (data.users.length < perPage) break
    page += 1
  }

  return all
}

async function run() {
  console.log(`🔄 Menyiapkan ${prepared.length} akun dari ${usersPath}...`)
  console.log(`📧 Domain email: ${domain}`)

  const existingUsers = await listAllUsers()
  const existingByEmail = new Map(
    existingUsers.map((user) => [user.email?.toLowerCase(), user])
  )

  let created = 0
  let updated = 0

  for (const user of prepared) {
    const metadata = { name: user.name, nik: user.nik, role: user.role, raw_password: password }
    const existing = existingByEmail.get(user.email)

    if (existing) {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
        password,
        user_metadata: metadata,
      })
      if (error) throw new Error(`Gagal mengupdate ${user.nik}: ${error.message}`)
      await supabaseAdmin.from('profiles').update({ raw_password: password }).eq('id', existing.id)
      updated += 1
      console.log(`♻️  ${user.name} (${user.nik}) diperbarui`)
    } else {
      const { data: newUser, error } = await supabaseAdmin.auth.admin.createUser({
        email: user.email,
        password,
        email_confirm: true,
        user_metadata: metadata,
      })
      if (error) throw new Error(`Gagal membuat ${user.nik}: ${error.message}`)
      if (newUser?.user?.id) {
        await supabaseAdmin.from('profiles').update({ raw_password: password }).eq('id', newUser.user.id)
      }
      created += 1
      console.log(`✅ ${user.name} (${user.nik}) dibuat`)
    }
  }

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log(`🎉 Selesai: ${created} akun baru, ${updated} akun diperbarui.`)
  console.log('⚠️ Password bersama tersimpan di .env.admin — jangan dikomit.')
  console.log('⚠️ Samakan AUTH_EMAIL_DOMAIN dengan VITE_AUTH_EMAIL_DOMAIN di .env.')
  console.log('⚠️ Jalankan 003_access_control.sql, lalu set role admin di tabel profiles.')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
}

run().catch((err) => {
  console.error('❌ Terjadi kesalahan fatal:', err)
  process.exit(1)
})
