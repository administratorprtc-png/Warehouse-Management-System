import { useState } from 'react'
import { ThermalPrintRoot } from '../../components/ThermalPrintRoot'
import { useThermalPrint } from '../../hooks/useThermalPrint'

const DUMMY_ITEMS = [
  {
    item_name: 'JRY61-MA10',
    qty: 500,
    unique_id: 'NER-WH261201000001',
    payload: 'JRY61-MA10.500.NER-WH261201000001',
    md_label: '01/12/2026',
    expired: false,
  },
  {
    item_name: 'JNJ62-4B10',
    qty: 400,
    unique_id: 'NER-WH261201000002',
    payload: 'JNJ62-4B10.400.NER-WH261201000002',
    md_label: '02/12/2026',
    expired: true,
  },
]

export function PrintTestPage() {
  const [notice, setNotice] = useState<string | null>(null)
  const { print, job } = useThermalPrint()

  const handlePrint = async () => {
    setNotice(null)
    const started = await print({
      locatorCode: 'LOK-TEST',
      headerLabel: 'LOCATOR',
      items: DUMMY_ITEMS,
    })
    if (!started) setNotice('No items available to print.')
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold text-slate-900">Thermal Print Test</h1>
      <p className="text-sm text-slate-600">
        An isolated page for testing the print pipeline without Supabase or a print agent.
      </p>

      {notice && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          {notice}
        </div>
      )}

      <div className="rounded-md border border-slate-300 bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold">Dummy Data</h2>
        <ul className="space-y-1 font-mono text-xs text-slate-700">
          {DUMMY_ITEMS.map((item) => (
            <li key={item.unique_id}>{item.payload}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handlePrint}
          className="flex h-11 items-center gap-2 rounded-md bg-[#1E3A8A] px-5 text-sm font-semibold text-white"
        >
          <span className="material-symbols-outlined text-lg">print</span>
          Test Print
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="h-11 rounded-md border border-slate-300 px-5 text-sm font-semibold text-slate-700"
        >
          Call window.print() directly
        </button>
      </div>

      <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-600">
        <li>Click Test Print — the print dialog should appear.</li>
        <li>Check the preview: it should contain labels and QR codes, not the web page.</li>
        <li>Preview is correct but no paper comes out = printer driver/settings issue, not a code issue.</li>
      </ol>

      <ThermalPrintRoot job={job} />
    </main>
  )
}
