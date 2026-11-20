import { PrintecLogo } from '../components/PrintecLogo'

export function ConfigNoticePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-4 select-none">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-card border border-border flex flex-col items-center text-center">
        <PrintecLogo className="w-16 h-16 mb-4" />

        <div className="inline-flex items-center gap-1.5 rounded-full bg-warning-light px-3 py-1 text-xs font-bold text-warning mb-3">
          <span className="material-symbols-rounded text-base">settings_alert</span>
          <span>Konfigurasi Supabase Diperlukan</span>
        </div>

        <h1 className="text-xl font-bold text-ink">Lengkapi File .env</h1>
        <p className="mt-2 text-xs text-ink-secondary text-left leading-relaxed">
          Aplikasi memerlukan koneksi database Supabase untuk berjalan. Silakan buka file{' '}
          <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
            .env
          </code>{' '}
          di root folder proyek dan isi variabel berikut:
        </p>

        {/* Code Block Example */}
        <div className="mt-4 w-full rounded-2xl bg-slate-900 p-4 text-left font-mono text-[11px] text-slate-100 overflow-x-auto shadow-inner">
          <p className="text-slate-400"># d:\Magang\WE 21 11\.env</p>
          <p className="mt-1">
            <span className="text-sky-300">VITE_SUPABASE_URL</span>=
            <span className="text-emerald-300">https://xxxx.supabase.co</span>
          </p>
          <p className="mt-1">
            <span className="text-sky-300">VITE_SUPABASE_ANON_KEY</span>=
            <span className="text-emerald-300">eyJhbGciOi...</span>
          </p>
          <p className="mt-1">
            <span className="text-sky-300">VITE_AUTH_EMAIL_DOMAIN</span>=
            <span className="text-emerald-300">warehouse.local</span>
          </p>
          <p className="mt-1">
            <span className="text-sky-300">VITE_ADMIN_NIK</span>=
            <span className="text-emerald-300">1234567890123456,987...</span>
          </p>
        </div>

        {/* Step by step guide */}
        <div className="mt-4 w-full text-left space-y-2 text-xs text-ink-secondary border-t border-border pt-4">
          <p className="font-semibold text-ink">Langkah Cepat:</p>
          <ol className="list-decimal list-inside space-y-1 text-[11px]">
            <li>Buka dashboard project di <strong>supabase.com</strong>.</li>
            <li>Jalankan <strong>001_init.sql</strong> lalu <strong>002_multi_user.sql</strong> di SQL Editor Supabase.</li>
            <li>Salin Project URL dan anon public key dari <strong>Project Settings → API</strong>.</li>
            <li>Buat akun dengan <strong>scripts/create-users.mjs</strong> dari <strong>users.json</strong>.</li>
            <li>Simpan file <strong>.env</strong>, lalu restart <code>npm run dev</code> di terminal.</li>
          </ol>
        </div>

        <div className="mt-5 w-full pt-3 border-t border-border flex items-center justify-between text-[11px] text-ink-muted">
          <span>Printec Locator System</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex items-center gap-1 font-semibold text-primary-600 hover:text-primary-700 active:scale-95"
          >
            <span className="material-symbols-rounded text-sm">refresh</span>
            Cek Ulang
          </button>
        </div>
      </div>
    </div>
  )
}
