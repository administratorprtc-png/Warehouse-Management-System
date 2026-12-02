import { PrintecLogo } from '../components/PrintecLogo'

export function ConfigNoticePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-4 select-none">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-card border border-border flex flex-col items-center text-center">
        <PrintecLogo className="w-16 h-16 mb-4" />

        <div className="inline-flex items-center gap-1.5 rounded-full bg-warning-light px-3 py-1 text-xs font-bold text-warning mb-3">
          <span className="material-symbols-rounded text-base">settings_alert</span>
          <span>Supabase Configuration Required</span>
        </div>

        <h1 className="text-xl font-bold text-ink">Complete Your .env File</h1>
        <p className="mt-2 text-xs text-ink-secondary text-left leading-relaxed">
          The app requires a Supabase database connection to run. Please open the{' '}
          <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
            .env
          </code>{' '}
          file in the project root folder and fill in these variables:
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
        </div>

        <p className="mt-2 w-full text-left text-[11px] text-ink-muted">
          VITE_AUTH_EMAIL_DOMAIN is only used to create internal email addresses{' '}
          <code className="font-mono font-bold text-ink">&lt;NIK&gt;@domain</code>. Users still sign up and sign in with their name, NIK, and password.
        </p>

        {/* Step by step guide */}
        <div className="mt-4 w-full text-left space-y-2 text-xs text-ink-secondary border-t border-border pt-4">
          <p className="font-semibold text-ink">Quick Steps:</p>
          <ol className="list-decimal list-inside space-y-1 text-[11px]">
            <li>Open your project dashboard at <strong>supabase.com</strong>.</li>
            <li>Run <strong>000_main_query_supabase.sql</strong> (or <strong>000_main_query.sql</strong> for regular PostgreSQL) on an empty database.</li>
            <li>Copy your Project URL and anon public key from <strong>Project Settings → API</strong>.</li>
            <li>Provision accounts with <strong>scripts/create-users.mjs</strong> from <strong>users.json</strong>.</li>
            <li>Accounts from <strong>create-users.mjs</strong> are auto-approved; self-signups wait for admin approval.</li>
            <li>Save the <strong>.env</strong> file, then restart <code>npm run dev</code> in your terminal.</li>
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
            Recheck
          </button>
        </div>
      </div>
    </div>
  )
}
