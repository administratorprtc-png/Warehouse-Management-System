import { useEffect, useState, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { getLocatorById, getItemsByLocator, type Locator, type Item } from '../lib/api'
import { formatScan } from '../lib/parser'

interface ItemWithQR extends Item {
  qrDataUrl: string
  payload: string
}

export function QRPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [locator, setLocator] = useState<Locator | null>(null)
  const [itemsWithQR, setItemsWithQR] = useState<ItemWithQR[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      if (!id) return
      try {
        setError(null)
        const [locData, itemsData] = await Promise.all([
          getLocatorById(id),
          getItemsByLocator(id),
        ])

        if (!locData) {
          setError('Lokator tidak ditemukan')
          return
        }
        setLocator(locData)

        // Generate QR data URL for each item
        const processed: ItemWithQR[] = await Promise.all(
          itemsData.map(async (item) => {
            // Must be exact canonical format: {item_name}.{qty}.{unique_id}
            const payload = formatScan({
              item_name: item.item_name,
              qty: item.qty,
              unique_id: item.unique_id,
            })

            const qrDataUrl = await QRCode.toDataURL(payload, {
              errorCorrectionLevel: 'M',
              margin: 1,
              width: 256,
              color: {
                dark: '#000000',
                light: '#FFFFFF',
              },
            })

            return {
              ...item,
              payload,
              qrDataUrl,
            }
          })
        )

        setItemsWithQR(processed)
        // Default to all selected
        setSelectedIds(new Set(processed.map((i) => i.id)))
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        setError(err?.message || 'Gagal menyiapkan data QR')
      } finally {
        setIsLoading(false)
      }
    }

    load()
  }, [id])

  // Select all / Deselect all
  const isAllSelected = useMemo(() => {
    return itemsWithQR.length > 0 && selectedIds.size === itemsWithQR.length
  }, [itemsWithQR, selectedIds])

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(itemsWithQR.map((i) => i.id)))
    }
  }

  const toggleItem = (itemId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(itemId)) {
        next.delete(itemId)
      } else {
        next.add(itemId)
      }
      return next
    })
  }

  // Filter items selected for print
  const printableItems = useMemo(() => {
    return itemsWithQR.filter((item) => selectedIds.has(item.id))
  }, [itemsWithQR, selectedIds])

  // Print handler: invokes window.print()
  const handlePrint = () => {
    if (printableItems.length === 0) {
      alert('Pilih setidaknya satu item untuk dicetak.')
      return
    }
    window.print()
  }

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-subtle">
        <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
          progress_activity
        </span>
      </div>
    )
  }

  if (error || !locator) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-surface-subtle p-6 text-center">
        <span className="material-symbols-rounded text-4xl text-danger">error</span>
        <h2 className="mt-2 text-base font-bold text-ink">Terjadi Masalah</h2>
        <p className="mt-1 text-xs text-ink-secondary">{error}</p>
        <button
          type="button"
          onClick={() => navigate(id ? `/lokator/${id}` : '/')}
          className="btn-primary mt-4"
        >
          Kembali ke Folder
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-subtle pb-28">
      {/* On-screen Header (hidden during print) */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/lokator/${locator.id}`)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink hover:bg-surface-muted active:scale-95"
            title="Kembali ke Folder"
          >
            <span className="material-symbols-rounded text-xl">arrow_back</span>
          </button>
          <div>
            <h1 className="text-sm font-bold text-ink">Generator Label QR</h1>
            <p className="font-mono text-xs text-primary-700 font-semibold">
              {locator.code}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrint}
            disabled={printableItems.length === 0}
            title="Simpan PDF (menggunakan cetak PDF browser)"
            className="flex h-10 items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-xs font-semibold text-ink shadow-xs hover:bg-surface-muted active:scale-95 disabled:opacity-50"
          >
            <span className="material-symbols-rounded text-lg text-primary-600">
              picture_as_pdf
            </span>
            <span className="hidden sm:inline">Simpan PDF</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={printableItems.length === 0}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-primary-600 px-4 text-xs font-bold text-white shadow-sm active:scale-95 disabled:opacity-50"
          >
            <span className="material-symbols-rounded text-lg">print</span>
            <span>Cetak ({printableItems.length})</span>
          </button>
        </div>
      </header>

      {/* Main on-screen view */}
      <main className="px-4 pt-4 flex-1">
        {/* Controls bar */}
        <div className="mb-4 flex items-center justify-between rounded-2xl bg-white p-3 border border-border shadow-xs">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isAllSelected}
              onChange={toggleSelectAll}
              className="h-4 w-4 rounded text-primary-600 focus:ring-primary-500"
            />
            <span className="text-xs font-semibold text-ink">
              {isAllSelected ? 'Batalkan Semua' : 'Pilih Semua'}
            </span>
          </label>

          <span className="text-xs text-ink-secondary">
            {printableItems.length} dari {itemsWithQR.length} dipilih
          </span>
        </div>

        {itemsWithQR.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center text-center p-6 rounded-3xl border border-dashed border-border bg-white">
            <span className="material-symbols-rounded text-4xl text-ink-muted">
              qr_code
            </span>
            <h3 className="mt-2 text-sm font-bold text-ink">Belum Ada Item</h3>
            <p className="mt-1 text-xs text-ink-secondary max-w-xs">
              Tambahkan item di folder lokator terlebih dahulu sebelum mencetak label QR.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {itemsWithQR.map((item) => {
              const isChecked = selectedIds.has(item.id)
              return (
                <div
                  key={item.id}
                  onClick={() => toggleItem(item.id)}
                  className={`card p-4 border transition-all cursor-pointer flex items-center gap-4 ${
                    isChecked
                      ? 'border-primary-500 ring-2 ring-primary-100'
                      : 'border-border'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => {}}
                    className="h-5 w-5 rounded text-primary-600 focus:ring-primary-500 shrink-0 pointer-events-none"
                  />

                  {/* QR Preview thumbnail */}
                  <div className="h-16 w-16 shrink-0 rounded-xl bg-white p-1 border border-border flex items-center justify-center">
                    <img
                      src={item.qrDataUrl}
                      alt={`QR ${item.unique_id}`}
                      className="h-full w-full object-contain"
                    />
                  </div>

                  {/* Item details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-primary-700 bg-primary-50 px-2 py-0.5 rounded-md border border-primary-200">
                        {locator.code}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink">
                        Qty: {item.qty}
                      </span>
                    </div>

                    <h3 className="font-semibold text-sm text-ink truncate mt-1">
                      {item.item_name}
                    </h3>
                    <p className="font-mono text-[11px] text-ink-secondary truncate">
                      {item.unique_id}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>

      {/* Floating Action Bar */}
      {printableItems.length > 0 && (
        <aside
          aria-label="Aksi Cetak"
          className="fixed bottom-0 inset-x-0 z-20 border-t border-border bg-white px-4 py-3 shadow-lg flex items-center justify-between"
        >
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted block">
              Siap Cetak
            </span>
            <span className="text-xs font-bold text-ink">
              {printableItems.length} Label (50x30mm)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="btn-secondary !py-2.5 !px-3.5 !min-h-[44px] text-xs"
              title="Simpan PDF menggunakan print-to-PDF browser"
            >
              <span className="material-symbols-rounded text-base text-primary-600">
                picture_as_pdf
              </span>
              <span>Simpan PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="btn-primary !py-2.5 !px-5 !min-h-[44px] text-xs"
            >
              <span className="material-symbols-rounded text-base">print</span>
              Cetak Semua Label
            </button>
          </div>
        </aside>
      )}

      {/* Dedicated Print Area: Visible only during @media print */}
      <div id="print-area" className="hidden">
        {printableItems.map((item) => (
          <div
            key={`print_${item.id}`}
            className="print-label"
            style={{
              width: '50mm',
              height: '30mm',
              boxSizing: 'border-box',
              padding: '2mm',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: 'Inter, sans-serif',
              backgroundColor: '#ffffff',
              color: '#000000',
              overflow: 'hidden',
              pageBreakAfter: 'always',
            }}
          >
            {/* Left: QR Code image */}
            <div
              style={{
                width: '23mm',
                height: '23mm',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={item.qrDataUrl}
                alt={item.payload}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  imageRendering: 'pixelated',
                }}
              />
            </div>

            {/* Right: Text labels */}
            <div
              style={{
                flex: 1,
                marginLeft: '2mm',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                overflow: 'hidden',
                lineHeight: 1.15,
              }}
            >
              {/* Locator */}
              <div
                style={{
                  fontSize: '9pt',
                  fontWeight: 'bold',
                  fontFamily: 'monospace',
                  letterSpacing: '-0.3px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {locator.code}
              </div>

              {/* Item Name */}
              <div
                style={{
                  fontSize: '8pt',
                  fontWeight: 'bold',
                  marginTop: '1mm',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {item.item_name}
              </div>

              {/* Unique ID */}
              <div
                style={{
                  fontSize: '6.5pt',
                  fontFamily: 'monospace',
                  color: '#333333',
                  marginTop: '0.8mm',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {item.unique_id}
              </div>

              {/* Qty */}
              <div
                style={{
                  fontSize: '8pt',
                  fontWeight: 'bold',
                  marginTop: '1mm',
                }}
              >
                QTY: {item.qty}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
