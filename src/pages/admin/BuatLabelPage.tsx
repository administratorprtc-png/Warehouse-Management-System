import { useEffect, useMemo, useState } from 'react'
import { PrintableThermalLabel } from '../../components/PrintableThermalLabel'
import { ThermalPrintRoot } from '../../components/ThermalPrintRoot'
import { useThermalPrint } from '../../hooks/useThermalPrint'
import {
  createPrintLabels,
  getLabelByPart,
  getPartsMaster,
  type PartMaster,
} from '../../lib/api'
import {
  buildLabelPayload,
  buildPrintPlan,
  formatMonthLabel,
  generateLabelUnique,
  getStationCode,
  setStationCode,
  validatePrintItem,
  type LabelMode,
  type PlannedLabel,
} from '../../lib/label'
import type { LabelForPrint } from '../../lib/printAgent'

type QueueStatus = 'ready' | 'sent' | 'failed'

interface QueueRow extends PlannedLabel {
  id: string
  description: string | null
  status: QueueStatus
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random()}`
}

function toLabelForPrint(row: QueueRow): LabelForPrint {
  return {
    uniqueCode: row.uniqueCode,
    payload: row.payload,
    part: row.part,
    qty: row.qty,
    description: row.description ?? null,
    monthLabel: row.monthLabel ?? null,
    fromLoc: row.fromLoc ?? null,
    toLoc: row.toLoc ?? null,
  }
}

export function BuatLabelPage() {
  const [parts, setParts] = useState<PartMaster[]>([])
  const [selectedPart, setSelectedPart] = useState('')
  const [partSearch, setPartSearch] = useState('')
  const [qty, setQty] = useState('400')
  const [copies, setCopies] = useState('1')
  const [mode, setMode] = useState<LabelMode>('Normal')
  const [stationCode, setStationCodeState] = useState(() => getStationCode())
  const [monthLabel, setMonthLabel] = useState(() => formatMonthLabel())
  const [queue, setQueue] = useState<QueueRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { print, job } = useThermalPrint()

  useEffect(() => {
    let isCurrent = true
    getPartsMaster()
      .then((data) => {
        if (!isCurrent) return
        setParts(data)
        setSelectedPart((previous) => previous || data[0]?.part || '')
      })
      .catch((err: unknown) => {
        if (!isCurrent) return
        setError(err instanceof Error ? err.message : 'Failed to load parts master')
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

  const previewPart = selectedPart ? selectedPart.trim().toUpperCase() : '-'
  const previewUnique = useMemo(
    () => generateLabelUnique(),
    [previewPart, qty, copies, mode, monthLabel]
  )
  const previewRow: QueueRow = queue[0] ?? {
    id: 'preview',
    part: previewPart,
    qty: Number(qty) || 0,
    copies: Number(copies) || 1,
    mode,
    fromLoc: selected?.from_loc ?? null,
    toLoc: selected?.to_loc ?? null,
    monthLabel,
    uniqueCode: previewUnique,
    payload: buildLabelPayload({ part: previewPart, qty: Number(qty) || 0 }, previewUnique),
    copyIndex: 1,
    description: selected?.description ?? null,
    status: 'ready',
  }

  function handleStationChange(raw: string) {
    try {
      setStationCodeState(setStationCode(raw))
    } catch {
      setStationCodeState(raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
    }
  }

  async function addToQueue() {
    setError(null)
    const item = {
      part: selectedPart,
      qty: Number(qty),
      copies: Number(copies),
      mode,
      fromLoc: selected?.from_loc ?? null,
      toLoc: selected?.to_loc ?? null,
      monthLabel,
    }
    const validation = validatePrintItem(item, parts)
    if (validation) {
      setError(validation)
      return
    }
    if (mode === 'RE') {
      const existing = await getLabelByPart(item.part.trim().toUpperCase())
      if (!existing) {
        setError('No existing canonical label found for this Part Number yet')
        return
      }
    }

    const planned = buildPrintPlan([item], new Set(queue.map((row) => row.uniqueCode)))
    const rows = planned.map((row) => ({
      ...row,
      id: makeId(),
      description: selected?.description ?? null,
      status: 'ready' as const,
    }))
    setQueue((previous) => [...previous, ...rows])
    setCopies('1')
  }

  function removeRow(id: string) {
    setQueue((previous) => previous.filter((row) => row.id !== id))
  }

  function duplicateRow(row: QueueRow) {
    setQueue((previous) => {
      const uniqueCode = generateLabelUnique(new Set(previous.map((entry) => entry.uniqueCode)))
      return [
        ...previous,
        {
          ...row,
          id: makeId(),
          uniqueCode,
          payload: buildLabelPayload(row, uniqueCode),
          status: 'ready' as const,
        },
      ]
    })
  }

  async function handlePrint() {
    if (queue.length === 0) {
      setError('Add at least one label to the list before printing')
      return
    }
    setError(null)
    setBusy(true)

    const used = new Set<string>()
    const freshQueue: QueueRow[] = queue.map((row) => {
      const uniqueCode = generateLabelUnique(used)
      used.add(uniqueCode)
      return {
        ...row,
        uniqueCode,
        payload: buildLabelPayload(row, uniqueCode),
        status: 'ready',
      }
    })
    setQueue(freshQueue)

    try {
      await createPrintLabels({ stationCode, items: freshQueue })
    } catch (err) {
      setError(
        `Label printed, but failed to save: ${err instanceof Error ? err.message : 'unknown error'}`
      )
    }

    try {
      const started = await print({
        locatorCode: stationCode,
        headerLabel: 'STATION',
        items: freshQueue.map((row) => ({
          item_name: row.part,
          qty: row.qty,
          unique_id: row.uniqueCode,
          payload: row.payload,
          md_label: row.monthLabel ?? null,
        })),
      })
      if (!started) {
        setError('No label with a Unique Code available to print')
      }
      setQueue((previous) => previous.map((row) => ({ ...row, status: 'sent' })))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to print labels')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50 text-slate-900">
      <header className="shrink-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">Create Thermal Labels</h2>
          <span className="rounded bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A8A]">
            ADMIN
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative w-64">
            <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-500">
              search
            </span>
            <input
              type="search"
              value={partSearch}
              onChange={(event) => setPartSearch(event.target.value)}
              placeholder="Search Parts Master..."
              className="h-10 w-full rounded-md border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>
        </div>
      </header>

      <main className="grid flex-1 min-h-0 overflow-y-auto grid-cols-12 items-start gap-5 p-5 pb-24">
        <section className="col-span-12 flex flex-col gap-4 rounded-md border border-slate-300 bg-white p-5 lg:col-span-5">
          <h3 className="text-base font-semibold">Label Parameters</h3>
          {error && (
            <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              <span className="material-symbols-outlined text-base">error</span>
              <span>{error}</span>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-500">Part (Parts Master)</span>
            <select
              value={selectedPart}
              onChange={(event) => setSelectedPart(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            >
              {visibleParts.length === 0 && <option value="">No parts available</option>}
              {visibleParts.map((part) => (
                <option key={part.part} value={part.part}>
                  {part.part} — {part.description ?? 'No description'}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>
              <span className="text-slate-500">Color:</span>{' '}
              <strong>{selected?.color ?? '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Packing:</span>{' '}
              <strong>{selected?.packing ?? '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">From-To:</span>{' '}
              <strong>
                {selected?.from_loc ?? 'PRINTEC'} → {selected?.to_loc ?? 'MATTEL'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Include:</span>{' '}
              <strong>{selected?.include ? 'Yes' : 'No'}</strong>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-500">Qty</span>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(event) => setQty(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-500">Copies</span>
              <input
                type="number"
                min={1}
                max={100}
                value={copies}
                onChange={(event) => setCopies(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-500">Station Code (6 chars)</span>
              <input
                value={stationCode}
                maxLength={6}
                onChange={(event) => handleStationChange(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 font-mono text-xs uppercase focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-500">Label Month</span>
              <input
                value={monthLabel}
                onChange={(event) => setMonthLabel(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Mode</span>
            <div className="flex flex-wrap items-center gap-4 text-sm">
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

          {mode === 'RE' && (
            <div className="flex flex-col gap-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
              <span className="text-[11px] font-semibold text-amber-900">
                Canonical Reprint (1 Part Number = 1 QR Code)
              </span>
              <p className="text-xs text-amber-900">
                RE reprints the existing canonical QR label for the selected Part Number and records an RE log entry.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={addToQueue}
            className="flex h-10 items-center justify-center gap-2 rounded-md border border-[#1E3A8A] bg-white text-sm font-semibold text-[#1E3A8A] hover:bg-blue-50"
          >
            <span className="material-symbols-outlined text-base">add</span>
            Add to List
          </button>
        </section>

        <section className="col-span-12 flex flex-col gap-4 rounded-md border border-slate-300 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <h3 className="text-base font-semibold">Live Label Preview</h3>
            <span className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-[#1E3A8A]">
              {previewRow.payload}
            </span>
          </div>
          <div className="flex justify-center py-3">
            <PrintableThermalLabel label={toLabelForPrint(previewRow)} />
          </div>
          <p className="text-xs text-slate-500">
            Station {stationCode} • Mode {mode} • {queue.length} labels in list • Initial size
            58×40 mm
          </p>
        </section>

        <section className="col-span-12 rounded-md border border-slate-300 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold">Print Queue</h3>
            <span className="text-xs text-slate-500">{queue.length} label</span>
          </div>
          {queue.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
              No labels yet. Select a part, then click Add to List.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="border-b border-slate-300 bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">No.</th>
                    <th className="px-3 py-2">Part</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Copies</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">Unique / Payload</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {queue.map((row, index) => (
                    <tr key={row.id}>
                      <td className="px-3 py-2 font-mono">{index + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-mono font-semibold">{row.part}</div>
                        <div className="text-slate-500">{row.description ?? ''}</div>
                      </td>
                      <td className="px-3 py-2">{row.qty}</td>
                      <td className="px-3 py-2">
                        {row.copyIndex}/{row.copies}
                      </td>
                      <td className="px-3 py-2">{row.mode}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        <div>{row.uniqueCode}</div>
                        <div className="text-slate-500">{row.payload}</div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-2 py-0.5 font-bold ${
                            row.status === 'sent'
                              ? 'bg-green-100 text-green-700'
                              : row.status === 'failed'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => duplicateRow(row)}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            className="rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <div className="shrink-0 z-20 flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-6 py-3">
        <p className="hidden text-xs text-slate-500 sm:block">
          Printing uses the browser dialog — select the thermal printer in the dialog, do not choose “Save as PDF”.
        </p>
        <button
          type="button"
          onClick={handlePrint}
          disabled={busy}
          className="flex h-12 items-center gap-2 rounded-md bg-[#1E3A8A] px-6 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-lg">print</span>
          <span>{busy ? 'Preparing...' : 'Print Labels'}</span>
        </button>
      </div>

      <ThermalPrintRoot job={job} />
    </div>
  )
}
