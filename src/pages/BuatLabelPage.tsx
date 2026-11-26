import { useEffect, useMemo, useState } from 'react'
import { CrispQRCode } from '../components/CrispQRCode'
import { getPartsMaster, type PartMaster } from '../lib/api'

const UNIQUE_CODE = 'NER-WH261125010622'

const A4_SLOTS = [
  'N4',
  'AJ4',
  'BF4',
  'N14',
  'AJ14',
  'BF14',
  'N24',
  'AJ24',
  'BF24',
  'N34',
  'AJ34',
  'BF34',
]

export function BuatLabelPage() {
  const [parts, setParts] = useState<PartMaster[]>([])
  const [selectedPart, setSelectedPart] = useState('')
  const [partSearch, setPartSearch] = useState('')
  const [qty, setQty] = useState('400')
  const [copies, setCopies] = useState('1')
  const [mode, setMode] = useState<'Normal' | 'RE'>('Normal')
  const [printType, setPrintType] = useState<'thermal' | 'a4'>('thermal')
  const [escPos, setEscPos] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isCurrent = true
    getPartsMaster()
      .then((data) => {
        if (!isCurrent) return
        setParts(data)
        setSelectedPart((prev) => prev || data[0]?.part || '')
      })
      .catch((err: unknown) => {
        if (!isCurrent) return
        setError(err instanceof Error ? err.message : 'Gagal memuat parts master')
      })
    return () => {
      isCurrent = false
    }
  }, [])

  const selected = useMemo(
    () => parts.find((part) => part.part === selectedPart) ?? null,
    [parts, selectedPart]
  )

  useEffect(() => {
    if (selected) setQty(String(selected.qty))
  }, [selected?.part])

  const visibleParts = useMemo(() => {
    const query = partSearch.trim().toLowerCase()
    if (!query) return parts
    return parts.filter((part) =>
      `${part.part} ${part.description ?? ''}`.toLowerCase().includes(query)
    )
  }, [parts, partSearch])

  const payload = `${selectedPart || '-'}.${qty || '0'}.${UNIQUE_CODE}`

  const handlePrint = () => {}

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">Buat Label</h2>
          <span className="rounded bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A8A]">
            ADMIN
          </span>
        </div>

        <div className="relative w-72">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-500 pointer-events-none">
            search
          </span>
          <input
            type="search"
            value={partSearch}
            onChange={(event) => setPartSearch(event.target.value)}
            placeholder="Cari Part Master..."
            className="h-12 w-full rounded-md border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
        </div>
      </header>

      <main className="grid flex-1 grid-cols-12 items-start gap-5 p-5 pb-24">
        <section className="col-span-12 flex flex-col gap-4 rounded-md border border-slate-300 bg-white p-5 lg:col-span-5">
          <h3 className="text-base font-semibold text-slate-900">Parameter Label</h3>

          {error && (
            <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              <span className="material-symbols-outlined text-base">error</span>
              <span>{error}</span>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-500">
              Part (Parts Master)
            </span>
            <select
              value={selectedPart}
              onChange={(event) => setSelectedPart(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            >
              {visibleParts.length === 0 && <option value="">Tidak ada part</option>}
              {visibleParts.map((part) => (
                <option key={part.part} value={part.part}>
                  {part.part} — {part.description ?? 'Tanpa deskripsi'}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>
              <span className="text-slate-500">Color:</span>{' '}
              <strong className="font-semibold">{selected?.color ?? '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Packing:</span>{' '}
              <strong className="font-semibold">{selected?.packing ?? '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">From-To:</span>{' '}
              <strong className="font-semibold">
                {selected?.from_loc ?? '—'} → {selected?.to_loc ?? '—'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Workcentre:</span>{' '}
              <strong className="font-mono text-[11px]">{selected?.workcentre ?? '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Countpoint:</span>{' '}
              <strong className="font-mono text-[11px]">
                {selected?.countpoint ? 'Ya' : 'Tidak'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Include:</span>{' '}
              <strong className="font-semibold">{selected?.include ? 'Ya' : 'Tidak'}</strong>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-500">Qty</span>
              <input
                type="number"
                min={0}
                value={qty}
                onChange={(event) => setQty(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-500">Jumlah Copy</span>
              <input
                type="number"
                min={1}
                value={copies}
                onChange={(event) => setCopies(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Mode</span>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'Normal'}
                    onChange={() => setMode('Normal')}
                    className="h-3.5 w-3.5 accent-[#1E3A8A]"
                  />
                  Normal
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'RE'}
                    onChange={() => setMode('RE')}
                    className="h-3.5 w-3.5 accent-[#1E3A8A]"
                  />
                  Recreate (RE)
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Tipe Cetak</span>
              <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setPrintType('thermal')}
                  className={`flex-1 rounded px-2.5 py-1 text-[11px] font-semibold ${
                    printType === 'thermal'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Thermal
                </button>
                <button
                  type="button"
                  onClick={() => setPrintType('a4')}
                  className={`flex-1 rounded px-2.5 py-1 text-[11px] font-semibold ${
                    printType === 'a4'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  A4 12-up
                </button>
              </div>
            </div>
          </div>

          {mode === 'RE' && (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span className="rounded bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                RE
              </span>
              <span>Cetak ulang tercatat ke Log dengan Unique tetap.</span>
            </div>
          )}
        </section>

        <section className="col-span-12 flex flex-col gap-4 rounded-md border border-slate-300 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <h3 className="text-base font-semibold text-slate-900">Live Label Preview</h3>
            <span className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-[#1E3A8A]">
              {payload}
            </span>
          </div>

          {printType === 'thermal' ? (
            <div className="flex justify-center py-4">
              <div className="flex w-80 flex-col gap-3 rounded-md border-2 border-slate-900 bg-white p-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-mono text-lg font-bold text-slate-900">
                    {selectedPart || '-'}
                  </span>
                  <span className="font-mono text-sm font-semibold text-[#1E3A8A]">
                    {qty || '0'} pcs
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <div className="shrink-0 rounded border border-slate-200 bg-white p-2">
                    <CrispQRCode payload={payload} className="h-20 w-20" />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 text-xs">
                    <p className="truncate font-semibold text-slate-900">
                      {selected?.description ?? 'Tanpa deskripsi'}
                    </p>
                    <p className="text-slate-500">Color: {selected?.color ?? '—'}</p>
                    <p className="text-slate-500">Packing: {selected?.packing ?? '—'}</p>
                    <p className="text-slate-500">
                      {selected?.from_loc ?? '—'} to {selected?.to_loc ?? '—'}
                    </p>
                  </div>
                </div>
                <p className="border-t border-slate-200 pt-1.5 text-center font-mono text-[11px] text-slate-500">
                  {UNIQUE_CODE}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3">
              {A4_SLOTS.map((slot) => (
                <div
                  key={slot}
                  className="flex flex-col gap-1 rounded border border-slate-300 bg-white p-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-[#1E3A8A]">
                      {slot}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{qty || '0'}</span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-slate-900">
                    {selectedPart || '-'}
                  </p>
                  <p className="truncate font-mono text-[11px] text-slate-500">{UNIQUE_CODE}</p>
                </div>
              ))}
            </div>
          )}

          <p className="text-xs text-slate-500">
            Mode: {mode} • Tipe: {printType === 'thermal' ? 'Thermal' : 'A4 12-up'} • Jumlah
            copy: {copies || '0'}
          </p>
        </section>
      </main>

      <div className="sticky bottom-0 z-20 flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-6 py-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
          <input
            type="checkbox"
            checked={escPos}
            onChange={(event) => setEscPos(event.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1E3A8A]"
          />
          <span>ESC-POS Thermal</span>
        </label>
        <button
          type="button"
          onClick={handlePrint}
          className="flex h-12 items-center gap-2 rounded-md bg-[#1E3A8A] px-6 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <span className="material-symbols-outlined text-lg">print</span>
          <span>Cetak Label</span>
        </button>
      </div>
    </div>
  )
}
