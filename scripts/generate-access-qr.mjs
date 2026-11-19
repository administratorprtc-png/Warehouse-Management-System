import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'
import QRCode from 'qrcode'

// Load .env.admin manually without external dotenv dependency
const envAdminPath = path.resolve(process.cwd(), '.env.admin')
if (!fs.existsSync(envAdminPath)) {
  console.error('❌ File .env.admin tidak ditemukan!')
  console.error('Silakan buat file .env.admin berdasarkan .env.admin.example:')
  console.error('SUPABASE_URL=https://your-project-ref.supabase.co')
  console.error('SUPABASE_SERVICE_ROLE_KEY=your-service-role-key')
  console.error('VITE_SHARED_EMAIL=warehouse@your-domain.com')
  process.exit(1)
}

const envContent = fs.readFileSync(envAdminPath, 'utf-8')
const env = {}
envContent.split('\n').forEach((line) => {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return
  const [key, ...rest] = trimmed.split('=')
  if (key && rest.length > 0) {
    env[key.trim()] = rest.join('=').trim()
  }
})

const supabaseUrl = env.SUPABASE_URL || process.env.SUPABASE_URL
const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
const sharedEmail = env.VITE_SHARED_EMAIL || process.env.VITE_SHARED_EMAIL

if (!supabaseUrl || !serviceRoleKey || !sharedEmail) {
  console.error('❌ Variabel SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, dan VITE_SHARED_EMAIL wajib diisi di .env.admin')
  process.exit(1)
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
})

async function run() {
  console.log('🔄 Memulai rotasi/pembuatan QR akses gudang...')
  console.log(`📧 Target akun: ${sharedEmail}`)

  // 1. Generate high-entropy secret (32 bytes = 64 hex characters or 43 base64 characters)
  const secret = crypto.randomBytes(32).toString('hex')
  const qrPayload = `PRINTEC-ACCESS:v1:${secret}`

  // 2. Find or update the shared warehouse user
  console.log('🔍 Mencari user di Supabase Auth...')
  const { data: userData, error: listError } = await supabaseAdmin.auth.admin.listUsers()
  if (listError) {
    console.error('❌ Gagal membaca daftar user:', listError.message)
    process.exit(1)
  }

  const existingUser = userData.users.find(
    (u) => u.email?.toLowerCase() === sharedEmail.toLowerCase()
  )

  let userId
  if (!existingUser) {
    console.log('ℹ️ User belum ada, membuat user baru...')
    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: sharedEmail,
      password: secret,
      email_confirm: true,
    })
    if (createError) {
      console.error('❌ Gagal membuat user:', createError.message)
      process.exit(1)
    }
    userId = newUser.user.id
    console.log(`✅ User berhasil dibuat (ID: ${userId})`)
  } else {
    userId = existingUser.id
    console.log(`ℹ️ Mengupdate password user (ID: ${userId})...`)
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: secret,
    })
    if (updateError) {
      console.error('❌ Gagal memperbarui password user:', updateError.message)
      process.exit(1)
    }
    console.log('✅ Password berhasil diperbarui')
  }

  // 3. Generate PNG QR code with high error correction
  const outputPath = path.resolve(process.cwd(), 'access-qr.png')
  console.log('🖨️ Membuat file gambar QR code...')

  await QRCode.toFile(outputPath, qrPayload, {
    errorCorrectionLevel: 'H',
    type: 'png',
    width: 600,
    margin: 4,
    color: {
      dark: '#111928',
      light: '#FFFFFF',
    },
  })

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('🎉 BERHASIL!')
  console.log(`📁 File QR tersimpan di: ${outputPath}`)
  console.log('🏷️ Judul cetak: "QR AKSES GUDANG PRINTEC"')
  console.log('⚠️ PERINGATAN: File access-qr.png dan .env.admin adalah rahasia dan TIDAK BOLEH dikomit ke git.')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
}

run().catch((err) => {
  console.error('❌ Terjadi kesalahan fatal:', err)
  process.exit(1)
})
